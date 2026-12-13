CREATE TABLE IF NOT EXISTS "ProductVisualEmbedding" (
    "productId" TEXT NOT NULL,
    "sourceUrl" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "vector" DOUBLE PRECISION[] NOT NULL,
    "indexedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProductVisualEmbedding_pkey" PRIMARY KEY ("productId"),
    CONSTRAINT "ProductVisualEmbedding_productId_fkey" FOREIGN KEY ("productId")
        REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ProductVisualEmbedding_indexedAt_idx"
    ON "ProductVisualEmbedding"("indexedAt");
