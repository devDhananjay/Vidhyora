-- Non-destructive additive migration for Vidyora Phase 2-5 platform expansion
-- Safe to run against existing production databases; touches zero existing columns or rows.

CREATE TABLE IF NOT EXISTS "ReviewReply" (
  "id" TEXT NOT NULL,
  "reviewId" TEXT NOT NULL,
  "sellerUserId" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReviewReply_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReviewReply_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "Review"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "ReviewReply_reviewId_key" ON "ReviewReply"("reviewId");
CREATE INDEX IF NOT EXISTS "ReviewReply_sellerUserId_idx" ON "ReviewReply"("sellerUserId");

CREATE TABLE IF NOT EXISTS "ProductQuestion" (
  "id" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "question" TEXT NOT NULL,
  "answer" TEXT,
  "answeredById" TEXT,
  "answeredAt" TIMESTAMP(3),
  "isPublished" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductQuestion_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProductQuestion_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ProductQuestion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ProductQuestion_answeredById_fkey" FOREIGN KEY ("answeredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ProductQuestion_productId_createdAt_idx" ON "ProductQuestion"("productId", "createdAt");
CREATE INDEX IF NOT EXISTS "ProductQuestion_userId_idx" ON "ProductQuestion"("userId");

CREATE TABLE IF NOT EXISTS "Notification" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "href" TEXT,
  "isRead" BOOLEAN NOT NULL DEFAULT false,
  "readAt" TIMESTAMP(3),
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Notification_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "Notification_userId_isRead_createdAt_idx" ON "Notification"("userId", "isRead", "createdAt");

CREATE TABLE IF NOT EXISTS "AccountDeletionRequest" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "reason" TEXT,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "notes" TEXT,
  "processedById" TEXT,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "processedAt" TIMESTAMP(3),
  CONSTRAINT "AccountDeletionRequest_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "AccountDeletionRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "AccountDeletionRequest_userId_status_idx" ON "AccountDeletionRequest"("userId", "status");

CREATE TABLE IF NOT EXISTS "SearchEvent" (
  "id" TEXT NOT NULL,
  "userId" TEXT,
  "query" TEXT NOT NULL,
  "normalizedQuery" TEXT NOT NULL,
  "resultCount" INTEGER NOT NULL DEFAULT 0,
  "clickedProductId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SearchEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "SearchEvent_normalizedQuery_createdAt_idx" ON "SearchEvent"("normalizedQuery", "createdAt");
CREATE INDEX IF NOT EXISTS "SearchEvent_createdAt_idx" ON "SearchEvent"("createdAt");

CREATE TABLE IF NOT EXISTS "StylistLook" (
  "id" TEXT NOT NULL,
  "userId" TEXT,
  "shareCode" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "occasion" TEXT,
  "budget" DECIMAL(12,2),
  "outfitColor" TEXT,
  "outfitCategory" TEXT,
  "preferredMetal" TEXT,
  "styleTags" JSONB,
  "aiSummary" TEXT,
  "productIds" JSONB NOT NULL,
  "totalPrice" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "outfitImageUrl" TEXT,
  "consentGiven" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StylistLook_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "StylistLook_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "StylistLook_shareCode_key" ON "StylistLook"("shareCode");
CREATE INDEX IF NOT EXISTS "StylistLook_userId_createdAt_idx" ON "StylistLook"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "StylistLook_shareCode_idx" ON "StylistLook"("shareCode");

CREATE TABLE IF NOT EXISTS "CuratedLook" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "subtitle" TEXT,
  "occasion" TEXT,
  "coverImage" TEXT,
  "productIds" JSONB NOT NULL,
  "bundleDiscountPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
  "sellerId" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "isFeatured" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CuratedLook_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CuratedLook_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "SellerProfile"("sellerId") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "CuratedLook_slug_key" ON "CuratedLook"("slug");
CREATE INDEX IF NOT EXISTS "CuratedLook_isActive_isFeatured_idx" ON "CuratedLook"("isActive", "isFeatured");
CREATE INDEX IF NOT EXISTS "CuratedLook_occasion_idx" ON "CuratedLook"("occasion");

CREATE TABLE IF NOT EXISTS "TryOnCalibration" (
  "id" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "jewelleryKind" TEXT NOT NULL,
  "transparentImageUrl" TEXT,
  "anchorX" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  "anchorY" DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  "scale" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
  "rotationDeg" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "isEligible" BOOLEAN NOT NULL DEFAULT true,
  "updatedById" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TryOnCalibration_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TryOnCalibration_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "TryOnCalibration_productId_key" ON "TryOnCalibration"("productId");

CREATE TABLE IF NOT EXISTS "DigitalJewelleryItem" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "productId" TEXT,
  "orderId" TEXT,
  "title" TEXT NOT NULL,
  "category" TEXT,
  "material" TEXT,
  "purchaseDate" TIMESTAMP(3),
  "purchasePrice" DECIMAL(12,2),
  "warrantyNotes" TEXT,
  "careNotes" TEXT,
  "imageUrl" TEXT,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "DigitalJewelleryItem_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "DigitalJewelleryItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "DigitalJewelleryItem_userId_createdAt_idx" ON "DigitalJewelleryItem"("userId", "createdAt");

CREATE TABLE IF NOT EXISTS "LoyaltyAccount" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "referralCode" TEXT NOT NULL,
  "tier" TEXT NOT NULL DEFAULT 'SILVER',
  "pointsBalance" INTEGER NOT NULL DEFAULT 0,
  "lifetimePoints" INTEGER NOT NULL DEFAULT 0,
  "birthdayMonth" INTEGER,
  "anniversaryDate" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LoyaltyAccount_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "LoyaltyAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyAccount_userId_key" ON "LoyaltyAccount"("userId");
CREATE UNIQUE INDEX IF NOT EXISTS "LoyaltyAccount_referralCode_key" ON "LoyaltyAccount"("referralCode");

CREATE TABLE IF NOT EXISTS "RewardTransaction" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "points" INTEGER NOT NULL,
  "balanceAfter" INTEGER NOT NULL,
  "orderId" TEXT,
  "referralId" TEXT,
  "description" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RewardTransaction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RewardTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "RewardTransaction_userId_createdAt_idx" ON "RewardTransaction"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "RewardTransaction_orderId_idx" ON "RewardTransaction"("orderId");

CREATE TABLE IF NOT EXISTS "LoyaltyConfig" (
  "id" TEXT NOT NULL DEFAULT 'default',
  "pointsPer100Inr" INTEGER NOT NULL DEFAULT 5,
  "pointValueInr" DECIMAL(6,2) NOT NULL DEFAULT 1,
  "silverThreshold" INTEGER NOT NULL DEFAULT 0,
  "goldThreshold" INTEGER NOT NULL DEFAULT 1000,
  "platinumThreshold" INTEGER NOT NULL DEFAULT 5000,
  "eliteThreshold" INTEGER NOT NULL DEFAULT 15000,
  "referralBonusReferrer" INTEGER NOT NULL DEFAULT 200,
  "referralBonusReferee" INTEGER NOT NULL DEFAULT 100,
  "birthdayBonusPoints" INTEGER NOT NULL DEFAULT 150,
  "pointsExpiryDays" INTEGER NOT NULL DEFAULT 365,
  "isEnabled" BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LoyaltyConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "Referral" (
  "id" TEXT NOT NULL,
  "referrerId" TEXT NOT NULL,
  "refereeId" TEXT NOT NULL,
  "codeUsed" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "orderId" TEXT,
  "rewardCreditedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Referral_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Referral_referrerId_fkey" FOREIGN KEY ("referrerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Referral_refereeId_fkey" FOREIGN KEY ("refereeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Referral_refereeId_key" ON "Referral"("refereeId");
CREATE INDEX IF NOT EXISTS "Referral_referrerId_status_idx" ON "Referral"("referrerId", "status");

CREATE TABLE IF NOT EXISTS "BridalProfile" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "shareCode" TEXT NOT NULL,
  "brideName" TEXT NOT NULL,
  "partnerName" TEXT,
  "weddingDate" TIMESTAMP(3),
  "region" TEXT,
  "totalBudget" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BridalProfile_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BridalProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "BridalProfile_shareCode_key" ON "BridalProfile"("shareCode");
CREATE INDEX IF NOT EXISTS "BridalProfile_userId_idx" ON "BridalProfile"("userId");

CREATE TABLE IF NOT EXISTS "BridalEvent" (
  "id" TEXT NOT NULL,
  "profileId" TEXT NOT NULL,
  "eventType" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "eventDate" TIMESTAMP(3),
  "allocatedBudget" DECIMAL(12,2) NOT NULL DEFAULT 0,
  "outfitNotes" TEXT,
  "outfitImageUrl" TEXT,
  "productIds" JSONB NOT NULL,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BridalEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BridalEvent_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "BridalProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "BridalEvent_profileId_sortOrder_idx" ON "BridalEvent"("profileId", "sortOrder");

CREATE TABLE IF NOT EXISTS "BridalConsultation" (
  "id" TEXT NOT NULL,
  "profileId" TEXT,
  "userId" TEXT,
  "name" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "preferredDate" TIMESTAMP(3) NOT NULL,
  "notes" TEXT,
  "status" TEXT NOT NULL DEFAULT 'REQUESTED',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BridalConsultation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BridalConsultation_profileId_fkey" FOREIGN KEY ("profileId") REFERENCES "BridalProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "BridalConsultation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "BridalConsultation_status_preferredDate_idx" ON "BridalConsultation"("status", "preferredDate");

CREATE TABLE IF NOT EXISTS "Reel" (
  "id" TEXT NOT NULL,
  "slug" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "caption" TEXT,
  "videoUrl" TEXT NOT NULL,
  "thumbnailUrl" TEXT,
  "creatorId" TEXT NOT NULL,
  "sellerId" TEXT,
  "productIds" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'PENDING',
  "likesCount" INTEGER NOT NULL DEFAULT 0,
  "viewsCount" INTEGER NOT NULL DEFAULT 0,
  "savesCount" INTEGER NOT NULL DEFAULT 0,
  "moderationNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "Reel_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "Reel_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "Reel_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "SellerProfile"("sellerId") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "Reel_slug_key" ON "Reel"("slug");
CREATE INDEX IF NOT EXISTS "Reel_status_createdAt_idx" ON "Reel"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "Reel_sellerId_idx" ON "Reel"("sellerId");

CREATE TABLE IF NOT EXISTS "ReelInteraction" (
  "id" TEXT NOT NULL,
  "reelId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "liked" BOOLEAN NOT NULL DEFAULT false,
  "saved" BOOLEAN NOT NULL DEFAULT false,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ReelInteraction_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ReelInteraction_reelId_fkey" FOREIGN KEY ("reelId") REFERENCES "Reel"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ReelInteraction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "ReelInteraction_reelId_userId_key" ON "ReelInteraction"("reelId", "userId");

CREATE TABLE IF NOT EXISTS "CustomizationSpec" (
  "id" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "allowEngraving" BOOLEAN NOT NULL DEFAULT false,
  "maxEngravingChars" INTEGER NOT NULL DEFAULT 20,
  "allowInitials" BOOLEAN NOT NULL DEFAULT false,
  "allowBirthstone" BOOLEAN NOT NULL DEFAULT false,
  "allowChainLength" BOOLEAN NOT NULL DEFAULT false,
  "chainLengths" JSONB,
  "finishes" JSONB,
  "extraPrice" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "leadTimeDays" INTEGER NOT NULL DEFAULT 5,
  "nonReturnable" BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CustomizationSpec_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CustomizationSpec_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "CustomizationSpec_productId_key" ON "CustomizationSpec"("productId");

CREATE TABLE IF NOT EXISTS "SellerStaff" (
  "id" TEXT NOT NULL,
  "sellerId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "role" TEXT NOT NULL DEFAULT 'CATALOGUE',
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "invitedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SellerStaff_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SellerStaff_sellerId_fkey" FOREIGN KEY ("sellerId") REFERENCES "SellerProfile"("sellerId") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SellerStaff_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "SellerStaff_sellerId_userId_key" ON "SellerStaff"("sellerId", "userId");
CREATE INDEX IF NOT EXISTS "SellerStaff_userId_idx" ON "SellerStaff"("userId");

CREATE TABLE IF NOT EXISTS "AuditLog" (
  "id" TEXT NOT NULL,
  "actorId" TEXT,
  "actorRole" TEXT,
  "action" TEXT NOT NULL,
  "entityType" TEXT NOT NULL,
  "entityId" TEXT,
  "metadata" JSONB,
  "ipAddress" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AuditLog_entityType_createdAt_idx" ON "AuditLog"("entityType", "createdAt");
CREATE INDEX IF NOT EXISTS "AuditLog_actorId_createdAt_idx" ON "AuditLog"("actorId", "createdAt");

CREATE TABLE IF NOT EXISTS "FeatureFlag" (
  "key" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "description" TEXT,
  "updatedById" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FeatureFlag_pkey" PRIMARY KEY ("key")
);

CREATE TABLE IF NOT EXISTS "ScheduledCampaign" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "description" TEXT,
  "bannerUrl" TEXT,
  "targetUrl" TEXT,
  "couponCode" TEXT,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "endsAt" TIMESTAMP(3) NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ScheduledCampaign_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ScheduledCampaign_isActive_startsAt_endsAt_idx" ON "ScheduledCampaign"("isActive", "startsAt", "endsAt");

CREATE TABLE IF NOT EXISTS "AnalyticsEvent" (
  "id" TEXT NOT NULL,
  "sessionId" TEXT,
  "userId" TEXT,
  "eventName" TEXT NOT NULL,
  "path" TEXT,
  "productId" TEXT,
  "metadata" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AnalyticsEvent_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "AnalyticsEvent_eventName_createdAt_idx" ON "AnalyticsEvent"("eventName", "createdAt");
CREATE INDEX IF NOT EXISTS "AnalyticsEvent_productId_createdAt_idx" ON "AnalyticsEvent"("productId", "createdAt");

CREATE TABLE IF NOT EXISTS "ContentReport" (
  "id" TEXT NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "reporterId" TEXT,
  "reason" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ContentReport_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "ContentReport_targetType_status_createdAt_idx" ON "ContentReport"("targetType", "status", "createdAt");

CREATE TABLE IF NOT EXISTS "CartItemCustomization" (
  "id" TEXT NOT NULL,
  "cartItemId" TEXT NOT NULL,
  "specSummary" TEXT NOT NULL,
  "extraPrice" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "customData" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CartItemCustomization_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CartItemCustomization_cartItemId_fkey" FOREIGN KEY ("cartItemId") REFERENCES "CartItem"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "CartItemCustomization_cartItemId_key" ON "CartItemCustomization"("cartItemId");

CREATE TABLE IF NOT EXISTS "OrderItemCustomization" (
  "id" TEXT NOT NULL,
  "orderItemId" TEXT NOT NULL,
  "specSummary" TEXT NOT NULL,
  "extraPrice" DECIMAL(10,2) NOT NULL DEFAULT 0,
  "customData" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "OrderItemCustomization_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OrderItemCustomization_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "OrderItemCustomization_orderItemId_key" ON "OrderItemCustomization"("orderItemId");

CREATE TABLE IF NOT EXISTS "CommunityLook" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "authorName" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "caption" TEXT,
  "imageUrl" TEXT NOT NULL,
  "productIds" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'APPROVED',
  "likesCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CommunityLook_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "CommunityLook_status_createdAt_idx" ON "CommunityLook"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "CommunityLook_userId_idx" ON "CommunityLook"("userId");
