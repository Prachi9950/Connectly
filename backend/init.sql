-- =============================================================================
-- Connectly — PostgreSQL 16 Database Schema
-- Optimized for ₹0 free-tier OCI Always-Free VM with B-Tree & GIN indexes
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- -----------------------------------------------------------------------------
-- 1. USERS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS users (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    username      VARCHAR(30) NOT NULL UNIQUE,
    email         VARCHAR(255) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    bio           VARCHAR(300) NOT NULL DEFAULT '',
    avatar_url    TEXT NOT NULL DEFAULT '',
    is_verified   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_username_format CHECK (username ~ '^[a-zA-Z0-9._]{3,30}$')
);

-- B-Tree indexes for case-insensitive lookups & recent user queries
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(username));
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower    ON users (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_users_created_at            ON users (created_at DESC);

-- GIN trigram index for fast partial username search (ILIKE '%query%')
CREATE INDEX IF NOT EXISTS idx_users_username_trgm ON users USING GIN (username gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_users_bio_trgm      ON users USING GIN (bio gin_trgm_ops);

-- -----------------------------------------------------------------------------
-- 2. POSTS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS posts (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    media_url    TEXT NOT NULL,
    media_type   VARCHAR(10) NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video')),
    caption      TEXT NOT NULL DEFAULT '',
    location_tag VARCHAR(120), -- Optional manual text tag only (NO GPS coordinates)
    shares_count INTEGER NOT NULL DEFAULT 0,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- B-Tree indexes for chronological home feed & profile grid queries
CREATE INDEX IF NOT EXISTS idx_posts_created_at      ON posts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_user_created_at ON posts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_location_tag    ON posts (location_tag) WHERE location_tag IS NOT NULL;

-- GIN full-text search index for searching captions and manual location tags
CREATE INDEX IF NOT EXISTS idx_posts_search_gin ON posts USING GIN (
    to_tsvector('english', COALESCE(caption, '') || ' ' || COALESCE(location_tag, ''))
);

-- -----------------------------------------------------------------------------
-- 3. STORIES (Auto-expire after 24 hours)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS stories (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    media_url  TEXT NOT NULL,
    media_type VARCHAR(10) NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours'),
    CONSTRAINT chk_story_expiry CHECK (expires_at > created_at)
);

-- B-Tree indexes for fetching active (non-expired) stories and periodic cleanup
CREATE INDEX IF NOT EXISTS idx_stories_expires_at      ON stories (expires_at DESC);
CREATE INDEX IF NOT EXISTS idx_stories_user_expires_at ON stories (user_id, expires_at DESC);

-- -----------------------------------------------------------------------------
-- 4. LIKES
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS likes (
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id    UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, post_id)
);

-- Composite PK covers (user_id, post_id); B-Tree index covers count/lookup by post_id
CREATE INDEX IF NOT EXISTS idx_likes_post_id ON likes (post_id);

-- -----------------------------------------------------------------------------
-- 5. COMMENTS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS comments (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id    UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_id  UUID REFERENCES comments(id) ON DELETE CASCADE,
    body       VARCHAR(1000) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ,
    CONSTRAINT chk_comment_not_empty CHECK (LENGTH(TRIM(body)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_comments_post_created ON comments (post_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_comments_user_id      ON comments (user_id);

CREATE TABLE IF NOT EXISTS comment_likes (
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    comment_id UUID NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, comment_id)
);

CREATE INDEX IF NOT EXISTS idx_comment_likes_comment_id ON comment_likes (comment_id);

-- -----------------------------------------------------------------------------
-- 6. FOLLOWS
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS follows (
    follower_id  UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    following_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (follower_id, following_id),
    CONSTRAINT chk_no_self_follow CHECK (follower_id <> following_id)
);

-- Composite PK covers "who does X follow?"; B-Tree index covers "who follows Y?"
CREATE INDEX IF NOT EXISTS idx_follows_following_id ON follows (following_id);

-- -----------------------------------------------------------------------------
-- 7. SAVED_POSTS (Bookmarks)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS saved_posts (
    user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id    UUID NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, post_id)
);

CREATE INDEX IF NOT EXISTS idx_saved_posts_user_created ON saved_posts (user_id, created_at DESC);
