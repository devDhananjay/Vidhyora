import type { ReactNode, SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function Svg({ children, ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      {children}
    </svg>
  );
}

export function IconNecklace(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M7 4.5c1.6 3.2 3.2 5.2 5 5.2s3.4-2 5-5.2" />
      <path d="M9.2 14.2 12 21l2.8-6.8" />
      <circle cx="12" cy="11.2" r="1.4" />
    </Svg>
  );
}

export function IconEarrings(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="8" cy="5.5" r="1.2" />
      <path d="M8 6.7v3.2" />
      <path d="M6.4 14.2c0-2.2 1.4-3.8 1.6-4.3.2.5 1.6 2.1 1.6 4.3a1.6 1.6 0 1 1-3.2 0Z" />
      <circle cx="16" cy="5.5" r="1.2" />
      <path d="M16 6.7v3.2" />
      <path d="M14.4 14.2c0-2.2 1.4-3.8 1.6-4.3.2.5 1.6 2.1 1.6 4.3a1.6 1.6 0 1 1-3.2 0Z" />
    </Svg>
  );
}

export function IconPendant(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6.5 4.5c1.8 3.4 3.6 5.4 5.5 5.4s3.7-2 5.5-5.4" />
      <path d="M12 10.2v2.2" />
      <path d="M12 12.4c-1.7 0-3 2.4-3 4.2 0 2 1.4 3.9 3 3.9s3-1.9 3-3.9c0-1.8-1.3-4.2-3-4.2Z" />
    </Svg>
  );
}

export function IconRing(props: IconProps) {
  return (
    <Svg {...props}>
      <ellipse cx="12" cy="15.2" rx="6.2" ry="4.3" />
      <path d="M7.2 13.2c.6-1.6 2.5-2.7 4.8-2.7s4.2 1.1 4.8 2.7" />
      <path d="M10.2 8.4 12 5.6l1.8 2.8-1.8 1.1-1.8-1.1Z" />
    </Svg>
  );
}

export function IconMangalsutra(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5.5 4.8c2.2 3.8 4.4 6 6.5 6s4.3-2.2 6.5-6" />
      <circle cx="9.2" cy="14.4" r="2.2" />
      <circle cx="14.8" cy="14.4" r="2.2" />
      <path d="M11 13.2h2" />
    </Svg>
  );
}

export function IconChain(props: IconProps) {
  return (
    <Svg {...props}>
      <ellipse cx="8.2" cy="8.4" rx="2.4" ry="3.2" transform="rotate(-35 8.2 8.4)" />
      <ellipse cx="12" cy="12" rx="2.4" ry="3.2" transform="rotate(-35 12 12)" />
      <ellipse cx="15.8" cy="15.6" rx="2.4" ry="3.2" transform="rotate(-35 15.8 15.6)" />
    </Svg>
  );
}

export function IconNosePin(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="8.5" cy="12" r="2.1" />
      <path d="M10.5 11.4c2.4-.8 5.2-.2 7.3 2.1" />
      <circle cx="8.5" cy="12" r="0.6" fill="currentColor" stroke="none" />
    </Svg>
  );
}

export function IconBangles(props: IconProps) {
  return (
    <Svg {...props}>
      <ellipse cx="12" cy="13.5" rx="6.4" ry="5" />
      <ellipse cx="12" cy="13.5" rx="4.2" ry="3.2" />
      <path d="M8.2 9.4c.7-1.5 2.2-2.4 3.8-2.4" />
    </Svg>
  );
}

export function IconBracelet(props: IconProps) {
  return (
    <Svg {...props}>
      <ellipse cx="12" cy="13" rx="7" ry="4.4" />
      <path d="M6.4 11.4c.5-1.8 2.8-3.1 5.6-3.1s5.1 1.3 5.6 3.1" />
      <circle cx="12" cy="8.3" r="1.2" />
    </Svg>
  );
}

export function IconNecklaceSet(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6.5 4.2c1.9 3.2 3.8 5 5.5 5s3.6-1.8 5.5-5" />
      <circle cx="12" cy="11.4" r="1.3" />
      <path d="M12 12.7 10.6 16h2.8L12 12.7Z" />
      <circle cx="7.2" cy="17.6" r="1.4" />
      <circle cx="16.8" cy="17.6" r="1.4" />
    </Svg>
  );
}

export function IconPendantSet(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M8 4.5c1.2 2.4 2.5 3.8 4 3.8s2.8-1.4 4-3.8" />
      <path d="M12 8.6v1.6" />
      <path d="M12 10.2c-1.2 0-2.1 1.7-2.1 3s1 2.7 2.1 2.7 2.1-1.4 2.1-2.7-0.9-3-2.1-3Z" />
      <circle cx="6.4" cy="17.8" r="1.5" />
      <circle cx="17.6" cy="17.8" r="1.5" />
    </Svg>
  );
}

export function IconDiamond(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M7.2 9.2 12 4.8l4.8 4.4L12 20.2 7.2 9.2Z" />
      <path d="M7.2 9.2h9.6" />
      <path d="M9.2 9.2 12 20.2 14.8 9.2" />
    </Svg>
  );
}

export function IconGift(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="4.5" y="10.2" width="15" height="9.3" rx="1.2" />
      <path d="M4.5 14h15" />
      <path d="M12 10.2v9.3" />
      <path d="M12 10.2c-1.8-2.8-4.8-3-5.6-1.4-.7 1.3.8 2.6 2.8 2.6H12" />
      <path d="M12 10.2c1.8-2.8 4.8-3 5.6-1.4.7 1.3-.8 2.6-2.8 2.6H12" />
    </Svg>
  );
}

export function IconGiftCard(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="3.5" y="6.5" width="17" height="11" rx="1.6" />
      <path d="M3.5 10.2h17" />
      <path d="M7.2 14.4h4.2" />
      <circle cx="16.2" cy="14.2" r="1.35" />
      <path d="M12 6.5c-1.2-2-3.3-2.1-3.9-1-.5.9.5 1.8 1.9 1.8H12" />
      <path d="M12 6.5c1.2-2 3.3-2.1 3.9-1 .5.9-.5 1.8-1.9 1.8H12" />
    </Svg>
  );
}

export function IconGiftFinder(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="11" cy="11" r="6.2" />
      <path d="M15.6 15.6 20 20" />
      <path d="M11 8.2v5.6" />
      <path d="M8.4 11h5.2" />
    </Svg>
  );
}

export function IconVidyoraAi(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m12 3.2-1.4 4.2H6.4L10 10.2 8.6 14.4 12 11.8l3.4 2.6L14 10.2l3.6-2.8h-4.2L12 3.2Z" />
      <path d="M5.5 17.8h13" />
      <path d="M7.2 20.2h9.6" />
    </Svg>
  );
}

/** Spark + plus — add listing with AI */
export function IconAiAdd(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M5.2 5.2v3.4M3.5 6.9h3.4" />
      <path d="m4.2 4.2 1 1M4.2 9.6l1-1" />
      <rect x="8.2" y="7.4" width="11.2" height="11.2" rx="2" />
      <path d="M13.8 10.6v4.8M11.4 13h4.8" />
    </Svg>
  );
}

/** Stacked product cards — master catalogue */
export function IconCatalogue(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="6.8" y="4.8" width="12" height="9.2" rx="1.4" />
      <path d="M5.2 8v8.6c0 .9.7 1.6 1.6 1.6H16" />
      <path d="M9.2 8h6.8M9.2 10.6h5" />
      <circle cx="10" cy="13.2" r="0.75" fill="currentColor" stroke="none" />
    </Svg>
  );
}

/** Outbound tray — marketplace export */
export function IconExport(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 15.6V6.2" />
      <path d="M8.4 9.6 12 6l3.6 3.6" />
      <path d="M5.4 18.4h13.2" />
      <path d="M6.6 18.4c.5-2 2.5-3.4 5.4-3.4s4.9 1.4 5.4 3.4" />
    </Svg>
  );
}

/** Inbound tray — bulk import */
export function IconBulkImport(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M12 5.2v9.4" />
      <path d="M8.4 11.2 12 14.8l3.6-3.6" />
      <path d="M5.4 18.6h13.2" />
      <path d="M6.6 18.6c.5-2 2.5-3.4 5.4-3.4s4.9 1.4 5.4 3.4" />
    </Svg>
  );
}

/** Layered sheets — templates & mapping */
export function IconTemplates(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="4.6" y="5" width="9" height="11" rx="1.3" />
      <rect x="10.4" y="8" width="9" height="11" rx="1.3" />
      <path d="M6.8 8.6h4.2M6.8 11h3.2" />
      <path d="M12.8 12.2h4.2M12.8 14.6h3" />
    </Svg>
  );
}

/** Framed images — image library */
export function IconImageLibrary(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="4.4" y="5.8" width="11.4" height="9.8" rx="1.3" />
      <path d="M4.4 12.8 7.6 9.8l2.5 2.2 1.7-1.5 3.4 2.3" />
      <circle cx="8" cy="8.6" r="1" />
      <path d="M9.2 17.8h9c.8 0 1.4-.6 1.4-1.4V9" />
    </Svg>
  );
}

/** Quill + spark — AI content studio */
export function IconContentStudio(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M14.6 4.6 19 9l-8.6 8.6H5.4v-5L14.6 4.6Z" />
      <path d="M13 6.2 17.4 10.6" />
      <path d="M5.4 17.6h5" />
      <path d="M5 4.8v2.6M3.7 6.1h2.6" />
    </Svg>
  );
}

/** Ticket / claim code */
export function IconClaimCode(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.5 9c0-1.1.9-2 2-2h11c1.1 0 2 .9 2 2v1.1a1.5 1.5 0 1 0 0 3V15c0 1.1-.9 2-2 2h-11c-1.1 0-2-.9-2-2v-1.1a1.5 1.5 0 1 0 0-3V9Z" />
      <path d="M10 7.8v8.4" strokeDasharray="1.5 1.5" />
    </Svg>
  );
}

export function IconWedding(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="9.2" cy="13" r="4.4" />
      <circle cx="14.8" cy="13" r="4.4" />
    </Svg>
  );
}

export function IconDaily(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M12 4.6v1.7M12 17.7v1.7M4.6 12h1.7M17.7 12h1.7" />
      <path d="m7 7 1.2 1.2M15.8 15.8 17 17M17 7l-1.2 1.2M7 17l1.2-1.2" />
    </Svg>
  );
}

export function IconGem(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M8 8.2h8l2.4 4.2L12 20 5.6 12.4 8 8.2Z" />
      <path d="M8 8.2 12 12.4 16 8.2" />
      <path d="M5.6 12.4h12.8" />
    </Svg>
  );
}

export function IconCoin(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="12" r="7" />
      <circle cx="12" cy="12" r="4.4" />
      <path d="M12 9.2v5.6" />
    </Svg>
  );
}

export function IconKada(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6 13.5c0-3.8 2.7-6.8 6-6.8s6 3 6 6.8" />
      <path d="M5.2 13.5h13.6" />
      <path d="M7.4 13.5c.4 3 2.2 5 4.6 5s4.2-2 4.6-5" />
    </Svg>
  );
}

export function IconPerson(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="12" cy="8" r="2.6" />
      <path d="M6.8 18.5c.7-3.2 2.6-4.8 5.2-4.8s4.5 1.6 5.2 4.8" />
    </Svg>
  );
}

const BY_LABEL: Record<string, (props: IconProps) => ReactNode> = {
  "all jewellery": IconNecklace,
  "all gold": IconBangles,
  "all diamond jewellery": IconDiamond,
  earrings: IconEarrings,
  jhumkas: IconEarrings,
  studs: IconEarrings,
  hoops: IconEarrings,
  drops: IconEarrings,
  pendants: IconPendant,
  "finger rings": IconRing,
  rings: IconRing,
  mangalsutra: IconMangalsutra,
  chains: IconChain,
  "nose pin": IconNosePin,
  "nose pins": IconNosePin,
  necklaces: IconNecklace,
  chokers: IconNecklace,
  "necklace set": IconNecklaceSet,
  "jewellery sets": IconNecklaceSet,
  bangles: IconBangles,
  bracelets: IconBracelet,
  anklets: IconBracelet,
  "pendants & earring set": IconPendantSet,
  gemstone: IconDiamond,
  emerald: IconDiamond,
  ruby: IconDiamond,
  accessories: IconGift,
  women: IconEarrings,
  men: IconPerson,
  kids: IconRing,
  unisex: IconDaily,
  "special coins": IconCoin,
  "gold coins": IconCoin,
  "1 gram": IconCoin,
  "2 gram": IconCoin,
  "4 gram": IconCoin,
  "8 gram": IconCoin,
  "10 gram": IconCoin,
  // Vidyora AI workspace
  "open vidyora ai": IconVidyoraAi,
  "add product with ai": IconAiAdd,
  "master catalogue": IconCatalogue,
  "export centre": IconExport,
  "bulk import": IconBulkImport,
  "templates & mapping": IconTemplates,
  "image library": IconImageLibrary,
  "ai content studio": IconContentStudio,
  // Gifting
  "buy a gift card": IconGiftCard,
  "buy gift card": IconGiftCard,
  "claim a code": IconClaimCode,
  "smart gift finder": IconGiftFinder,
  "for her": IconEarrings,
  "for him": IconChain,
  "for mum": IconMangalsutra,
  "for a friend": IconGift,
  wife: IconEarrings,
  mother: IconMangalsutra,
  sister: IconBracelet,
  girlfriend: IconPendant,
  friend: IconGift,
};

export function jewelleryIconFor(label: string) {
  const key = label.toLowerCase().trim();
  if (BY_LABEL[key]) return BY_LABEL[key];
  if (key.includes("pendant") && key.includes("earring")) return IconPendantSet;
  if (key.includes("necklace set") || key.includes("jewellery set"))
    return IconNecklaceSet;
  if (key.includes("mangalsutra")) return IconMangalsutra;
  if (
    key.includes("earring") ||
    key.includes("jhumka") ||
    key.includes("stud") ||
    key.includes("hoop") ||
    key.includes("drop")
  )
    return IconEarrings;
  if (key.includes("nose")) return IconNosePin;
  if (key.includes("chain")) return IconChain;
  if (key.includes("choker") || key.includes("necklace")) return IconNecklace;
  if (key.includes("pendant")) return IconPendant;
  if (key.includes("bangle")) return IconBangles;
  if (key.includes("anklet") || key.includes("bracelet")) return IconBracelet;
  if (key.includes("kada")) return IconKada;
  if (key.includes("ring")) return IconRing;
  if (key.includes("coin")) return IconCoin;
  if (
    key.includes("gemstone") ||
    key.includes("emerald") ||
    key.includes("ruby") ||
    key.includes("diamond")
  )
    return IconDiamond;
  if (key.includes("finder") || key.includes("smart gift")) return IconGiftFinder;
  if (key.includes("claim") && key.includes("code")) return IconClaimCode;
  if (key.includes("catalogue")) return IconCatalogue;
  if (key.includes("export")) return IconExport;
  if (key.includes("bulk import") || key.endsWith(" import") || key === "import")
    return IconBulkImport;
  if (key.includes("template") || key.includes("mapping")) return IconTemplates;
  if (key.includes("image library") || key.endsWith(" library")) return IconImageLibrary;
  if (key.includes("content studio") || (key.includes("content") && key.includes("ai")))
    return IconContentStudio;
  if (key.includes("add product") || key.includes("photo to marketplace"))
    return IconAiAdd;
  if (key.includes("vidyora ai") || key.includes("seller ai") || key.includes("open vidyora"))
    return IconVidyoraAi;
  if (key.includes("gift card") || key.includes("₹") || key.includes("rs")) return IconGiftCard;
  if (key.includes("for her") || key === "wife" || key === "girlfriend") return IconEarrings;
  if (key.includes("for him") || key === "husband" || key === "boyfriend") return IconChain;
  if (key.includes("for mum") || key === "mother" || key === "mom") return IconMangalsutra;
  if (key === "sister") return IconBracelet;
  if (key.includes("friend")) return IconGift;
  if (key.includes("accessor") || key.includes("gift") || key.includes("gram"))
    return IconGift;
  if (key.includes("gold")) return IconBangles;
  return IconNecklace;
}

export function JewelleryLineIcon({
  label,
  className,
}: {
  label: string;
  className?: string;
}) {
  const Icon = jewelleryIconFor(label);
  return <Icon className={className} />;
}
