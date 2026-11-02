-- V19: Branch Email Authentication and Gamification System
-- Adds email/password auth per branch, achievements, XP, levels, rewards, streaks

-- 1. Branch Users (Email/Password Authentication per Branch)
CREATE TABLE IF NOT EXISTS branch_users (
    user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    branch_id UUID NOT NULL
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE CASCADE,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    iterations INT NOT NULL DEFAULT 600000,
    role VARCHAR(50) NOT NULL DEFAULT 'BRANCH_MANAGER',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_branch_users_tenant_branch
    ON branch_users (tenant_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_branch_users_email
    ON branch_users (email);

-- 1b. Password Reset Tokens
CREATE TABLE IF NOT EXISTS password_reset_tokens (
    user_id UUID PRIMARY KEY
        REFERENCES branch_users(user_id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. Gamification Achievements
CREATE TABLE IF NOT EXISTS gamification_achievements (
    achievement_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    branch_id UUID
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE CASCADE,
    code VARCHAR(100) NOT NULL UNIQUE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    icon VARCHAR(100),
    category VARCHAR(50) NOT NULL, -- DELIVERY, SALES, ENGAGEMENT, VOICE, STREAK
    xp_reward INT NOT NULL,
    requirement_type VARCHAR(50) NOT NULL, -- COUNT, STREAK, AMOUNT, FIRST, CUSTOM
    requirement_value JSONB NOT NULL DEFAULT '{}'::JSONB,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_achievements_tenant_branch
    ON gamification_achievements (tenant_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_achievements_code
    ON gamification_achievements (code);

-- 3. User Gamification State
CREATE TABLE IF NOT EXISTS user_gamification (
    user_id UUID PRIMARY KEY
        REFERENCES branch_users(user_id) ON DELETE CASCADE,
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    branch_id UUID NOT NULL
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE CASCADE,
    total_xp BIGINT NOT NULL DEFAULT 0,
    current_level INT NOT NULL DEFAULT 1,
    current_streak INT NOT NULL DEFAULT 0,
    longest_streak INT NOT NULL DEFAULT 0,
    last_activity_date DATE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_user_gamification_tenant_branch
    ON user_gamification (tenant_id, branch_id);

-- 4. XP Log (Audit Trail)
CREATE TABLE IF NOT EXISTS xp_log (
    log_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL
        REFERENCES branch_users(user_id) ON DELETE CASCADE,
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    branch_id UUID NOT NULL
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE CASCADE,
    action VARCHAR(100) NOT NULL, -- ORDER_DELIVERED, VOICE_CHAT, DAILY_LOGIN, ACHIEVEMENT_EARNED, etc.
    xp_earned INT NOT NULL,
    metadata JSONB DEFAULT '{}'::JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_xp_log_user
    ON xp_log (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_xp_log_tenant_branch
    ON xp_log (tenant_id, branch_id);

-- 5. User Achievements (Junction)
CREATE TABLE IF NOT EXISTS user_achievements (
    user_achievement_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL
        REFERENCES branch_users(user_id) ON DELETE CASCADE,
    achievement_id UUID NOT NULL
        REFERENCES gamification_achievements(achievement_id) ON DELETE CASCADE,
    earned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    notified BOOLEAN NOT NULL DEFAULT FALSE,
    UNIQUE (user_id, achievement_id)
);

CREATE INDEX IF NOT EXISTS idx_user_achievements_user
    ON user_achievements (user_id);

-- 6. Gamification Rewards (Redeemable)
CREATE TABLE IF NOT EXISTS gamification_rewards (
    reward_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    branch_id UUID
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    icon VARCHAR(100),
    cost_xp INT NOT NULL,
    reward_type VARCHAR(50) NOT NULL, -- DISCOUNT_COUPON, FREE_DELIVERY, PRIORITY_SUPPORT, MERCHANDISE, CUSTOM
    reward_value JSONB NOT NULL DEFAULT '{}'::JSONB,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    stock INT, -- NULL = unlimited
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_rewards_tenant_branch
    ON gamification_rewards (tenant_id, branch_id);

-- 7. User Rewards (Claimed/Redeemed)
CREATE TABLE IF NOT EXISTS user_rewards (
    user_reward_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL
        REFERENCES branch_users(user_id) ON DELETE CASCADE,
    reward_id UUID NOT NULL
        REFERENCES gamification_rewards(reward_id) ON DELETE CASCADE,
    claimed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    status VARCHAR(50) NOT NULL DEFAULT 'CLAIMED', -- CLAIMED, REDEEMED, EXPIRED
    redeemed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_user_rewards_user
    ON user_rewards (user_id);

-- 8. Branch Market Studies (AI-Generated)
CREATE TABLE IF NOT EXISTS branch_market_studies (
    study_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    branch_id UUID NOT NULL
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE CASCADE,
    analysis_json JSONB NOT NULL,
    recommendations_json JSONB NOT NULL,
    generated_by VARCHAR(50) NOT NULL, -- OLLAMA, GROQ, CLAUDE
    generated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    valid_until TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_market_studies_tenant_branch
    ON branch_market_studies (tenant_id, branch_id);

-- 9. Price Optimization History
CREATE TABLE IF NOT EXISTS price_optimization_history (
    optimization_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id VARCHAR(32) NOT NULL
        REFERENCES business_tenants(tenant_id) ON DELETE CASCADE,
    branch_id UUID NOT NULL
        REFERENCES tenant_delivery_branches(branch_id) ON DELETE CASCADE,
    order_id UUID
        REFERENCES tenant_delivery_orders(id) ON DELETE SET NULL,
    platform VARCHAR(50) NOT NULL,
    original_fee NUMERIC(10,2) NOT NULL,
    optimized_fee NUMERIC(10,2) NOT NULL,
    savings NUMERIC(10,2) NOT NULL,
    ai_recommendation TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_price_opt_tenant_branch
    ON price_optimization_history (tenant_id, branch_id);
CREATE INDEX IF NOT EXISTS idx_price_opt_order
    ON price_optimization_history (order_id);

-- 10. Demo Data Tracking (on tenant_delivery_branches)
ALTER TABLE tenant_delivery_branches
    ADD COLUMN IF NOT EXISTS demo_data_generated BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS demo_generated_at TIMESTAMPTZ;

-- 11. Triggers for updated_at
CREATE OR REPLACE FUNCTION set_branch_users_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_branch_users_updated ON branch_users;
CREATE TRIGGER trg_branch_users_updated
    BEFORE UPDATE ON branch_users
    FOR EACH ROW EXECUTE FUNCTION set_branch_users_updated_at();

CREATE OR REPLACE FUNCTION set_user_gamification_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_user_gamification_updated ON user_gamification;
CREATE TRIGGER trg_user_gamification_updated
    BEFORE UPDATE ON user_gamification
    FOR EACH ROW EXECUTE FUNCTION set_user_gamification_updated_at();

-- 12. Default Achievements (inserted per tenant on first branch creation - handled by service)
-- These are template codes; actual rows created by service when branches are registered

-- 13. View for gamification leaderboard
CREATE OR REPLACE VIEW v_gamification_leaderboard AS
SELECT
    ug.user_id,
    bu.email,
    bu.branch_id,
    b.name AS branch_name,
    ug.total_xp,
    ug.current_level,
    ug.current_streak,
    ug.longest_streak,
    bu.tenant_id,
    ROW_NUMBER() OVER (PARTITION BY bu.tenant_id ORDER BY ug.total_xp DESC) AS tenant_rank,
    ROW_NUMBER() OVER (PARTITION BY bu.branch_id ORDER BY ug.total_xp DESC) AS branch_rank
FROM user_gamification ug
JOIN branch_users bu ON bu.user_id = ug.user_id
JOIN tenant_delivery_branches b ON b.branch_id = ug.branch_id
WHERE bu.is_active = TRUE;