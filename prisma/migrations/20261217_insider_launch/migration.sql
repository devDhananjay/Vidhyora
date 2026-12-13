INSERT INTO "InsiderClubConfig" ("id", "tiers", "isEnabled", "updatedAt")
VALUES ('default', '{
  "SILVER": {
    "minimumPoints": 0,
    "benefits": "Everyday styling guide\nPair small hoops or studs with a single pendant for daily wear. Match the necklace length to your neckline and use the ring size calculator before ordering a ring.",
    "earlyAccess": "",
    "offerCode": ""
  },
  "GOLD": {
    "minimumPoints": 1000,
    "benefits": "Occasion styling guide\nFor a high neckline, try statement earrings with a slim bangle. For a deeper neckline, make the necklace the focal piece and choose smaller earrings. Use Vidyora Mirror to compare the pairings.",
    "earlyAccess": "",
    "offerCode": ""
  },
  "PLATINUM": {
    "minimumPoints": 5000,
    "benefits": "Bridal jewellery planning guide\nChoose a focal piece for each event, then coordinate your earrings and bangles with the neckline and embroidery. Use Bridal Studio to save looks by event and check necklace, ring and bangle measurements before ordering.",
    "earlyAccess": "",
    "offerCode": ""
  }
}'::jsonb, TRUE, CURRENT_TIMESTAMP)
ON CONFLICT ("id") DO NOTHING;
