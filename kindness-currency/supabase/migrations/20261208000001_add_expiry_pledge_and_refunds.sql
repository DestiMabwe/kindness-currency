-- Receiver choices (use now / bank / decline), the expiry pledge and the 80/20 refund.
-- Everything here is per coupon SET (see PRD "Receiver Choices, Expiry Pledge and Refund").
-- Gated in the app by flags.expiryPledge; the schema itself is inert until the app uses it.

-- Coupon lifecycle: a declined set marks its unredeemed coupons 'declined'; an expired, pledged set
-- marks them 'expired_pledged'. Existing 'viewed' coupons keep working (treated as "opened").
ALTER TABLE coupons DROP CONSTRAINT IF EXISTS coupons_status_check;
ALTER TABLE coupons ADD CONSTRAINT coupons_status_check
  CHECK (status IN ('sent', 'viewed', 'redeemed', 'declined', 'expired_pledged'));

ALTER TABLE coupon_sets
  ADD COLUMN recipient_choice TEXT CHECK (recipient_choice IN ('active', 'banked', 'declined')),
  ADD COLUMN recipient_choice_at TIMESTAMPTZ,
  ADD COLUMN banked_reminder_at TIMESTAMPTZ,
  ADD COLUMN banked_reminder_sent_at TIMESTAMPTZ,
  ADD COLUMN pledged_at TIMESTAMPTZ;

-- What each order was charged in, so a refund and the pledge can be computed later. The cart
-- snapshot alone stores only {slug, qty}. Orders placed before this migration have region NULL and
-- their instances have paid_cents NULL, which the app treats as "nothing to refund", never a guess.
ALTER TABLE orders ADD COLUMN region TEXT CHECK (region IN ('US', 'UK', 'ZA'));
-- The share of the order's actual charge (after every discount) attributable to one set. The shares
-- of an order never add up to more than orders.amount_cents.
ALTER TABLE purchased_instances ADD COLUMN paid_cents INTEGER CHECK (paid_cents >= 0);

-- Symbolic pledge: recorded for the admin funnel, never charged. One per set.
CREATE TABLE pledges (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_set_id UUID NOT NULL UNIQUE REFERENCES coupon_sets(id) ON DELETE CASCADE,
  amount_minor  INTEGER NOT NULL CHECK (amount_minor >= 0),
  currency      TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One refund per set, ever: the UNIQUE constraint is the idempotency guarantee. A row is created
-- 'pending' inside claim_expired_set(); amount_cents is filled in by the app afterwards.
CREATE TABLE refunds (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_set_id      UUID NOT NULL UNIQUE REFERENCES coupon_sets(id) ON DELETE CASCADE,
  order_id           UUID NOT NULL REFERENCES orders(id),
  paystack_reference TEXT NOT NULL,            -- the ORIGINAL transaction's reference
  paystack_refund_id TEXT,                     -- set once Paystack accepts the refund
  -- Stamped just BEFORE the Paystack call. A row with attempted_at but no paystack_refund_id means a
  -- crash mid-call: it is never auto-retried (it might already have been sent), only flagged for review.
  attempted_at       TIMESTAMPTZ,
  amount_cents       INTEGER CHECK (amount_cents > 0),
  currency           TEXT NOT NULL DEFAULT 'ZAR',
  status             TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'refunded', 'failed')),
  failure_reason     TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE pledges ENABLE ROW LEVEL SECURITY;
ALTER TABLE refunds ENABLE ROW LEVEL SECURITY;

-- An expiry date is the last open day: the set expires at 00:00 UTC the day after.
CREATE OR REPLACE FUNCTION kc_set_expired(p_expiry DATE) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT p_expiry IS NOT NULL AND NOW() >= ((p_expiry + 1)::TIMESTAMP AT TIME ZONE 'UTC');
$$;

-- The recipient's choice for the whole set. Final once declined; refused once the set has expired.
-- Returns the outcome so the caller can show the right warm message.
CREATE OR REPLACE FUNCTION recipient_choose_set(p_set_id UUID, p_choice TEXT, p_banked_at TIMESTAMPTZ DEFAULT NULL)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  v_set coupon_sets%ROWTYPE;
BEGIN
  IF p_choice NOT IN ('active', 'banked', 'declined') THEN
    RAISE EXCEPTION 'INVALID_CHOICE';
  END IF;

  SELECT * INTO v_set FROM coupon_sets WHERE id = p_set_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_FOUND'; END IF;

  IF v_set.recipient_choice = 'declined' THEN RETURN 'already_declined'; END IF;
  IF v_set.pledged_at IS NOT NULL OR kc_set_expired(v_set.expiry_date) THEN RETURN 'expired'; END IF;

  IF p_choice = 'banked' THEN
    IF p_banked_at IS NULL OR p_banked_at <= NOW() THEN RAISE EXCEPTION 'SLOT_REQUIRED'; END IF;
    IF v_set.expiry_date IS NOT NULL AND p_banked_at >= ((v_set.expiry_date + 1)::TIMESTAMP AT TIME ZONE 'UTC') THEN
      RAISE EXCEPTION 'SLOT_AFTER_EXPIRY';
    END IF;
  END IF;

  UPDATE coupon_sets
  SET recipient_choice = p_choice,
      recipient_choice_at = NOW(),
      banked_reminder_at = CASE WHEN p_choice = 'banked' THEN p_banked_at ELSE NULL END,
      banked_reminder_sent_at = NULL
  WHERE id = p_set_id;

  IF p_choice = 'declined' THEN
    UPDATE coupons SET status = 'declined' WHERE set_id = p_set_id AND status IN ('sent', 'viewed');
  END IF;

  RETURN p_choice;
END;
$$;

-- Atomically claims one expired, unredeemed, non-declined set: marks its coupons expired_pledged,
-- stamps the set, records the pledge and (when something was actually paid) a 'pending' refund
-- row. Safe to call twice or concurrently: the row lock plus pledged_at make the second call a no-op.
CREATE OR REPLACE FUNCTION claim_expired_set(
  p_set_id UUID,
  p_pledge_minor INTEGER,
  p_pledge_currency TEXT,
  p_order_id UUID,
  p_paid_cents INTEGER
) RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
  v_set coupon_sets%ROWTYPE;
  v_total INTEGER;
  v_unredeemed INTEGER;
  v_reference TEXT;
BEGIN
  SELECT * INTO v_set FROM coupon_sets WHERE id = p_set_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('result', 'skipped'); END IF;

  IF NOT kc_set_expired(v_set.expiry_date)
     OR v_set.recipient_choice = 'declined'
     OR v_set.pledged_at IS NOT NULL THEN
    RETURN jsonb_build_object('result', 'skipped');
  END IF;

  SELECT COUNT(*) INTO v_total FROM coupons WHERE set_id = p_set_id;

  UPDATE coupons SET status = 'expired_pledged' WHERE set_id = p_set_id AND status IN ('sent', 'viewed');
  GET DIAGNOSTICS v_unredeemed = ROW_COUNT;

  IF v_unredeemed = 0 THEN RETURN jsonb_build_object('result', 'skipped'); END IF;

  UPDATE coupon_sets SET pledged_at = NOW() WHERE id = p_set_id;
  INSERT INTO pledges (coupon_set_id, amount_minor, currency) VALUES (p_set_id, p_pledge_minor, p_pledge_currency);

  IF p_order_id IS NOT NULL AND COALESCE(p_paid_cents, 0) > 0 THEN
    SELECT paystack_reference INTO v_reference FROM orders WHERE id = p_order_id;
    INSERT INTO refunds (coupon_set_id, order_id, paystack_reference) VALUES (p_set_id, p_order_id, v_reference);
  END IF;

  RETURN jsonb_build_object('result', 'claimed', 'unredeemed', v_unredeemed, 'total', v_total, 'reference', v_reference);
END;
$$;
