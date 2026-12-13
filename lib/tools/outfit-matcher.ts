import { z } from "zod";
import { outfitFinishes } from "@/lib/products/catalogue-preferences";

const colours = ["Black", "Navy", "Ivory", "Red", "Yellow", "Emerald Green", "Pastel Pink"] as const;
const outfits = ["Saree", "Lehenga", "Kurta", "Dress", "Western separates"] as const;
const occasions = ["Daily", "Office", "Party", "Wedding", "Festive"] as const;
const styles = ["Minimal", "Classic", "Statement", "Traditional", "Modern"] as const;
const budgetOptions = ["500", "1000", "2000", "5000"] as const;

export const outfitQuestions = [
  { key: "colour", label: "Outfit colour", options: colours },
  { key: "outfit", label: "Outfit type", options: outfits },
  { key: "occasion", label: "Occasion", options: occasions },
  { key: "finish", label: "Preferred jewellery finish", options: outfitFinishes },
  { key: "budget", label: "Maximum budget", options: budgetOptions },
  { key: "style", label: "Personal style", options: styles },
] as const;

export const outfitSchema = z.object({
  colour: z.enum(colours), outfit: z.enum(outfits), occasion: z.enum(occasions),
  finish: z.enum(outfitFinishes), budget: z.enum(budgetOptions), style: z.enum(styles),
});

export function suggestOutfitFinish(answers: z.infer<typeof outfitSchema>) {
  if (answers.finish !== "Auto") return answers.finish;
  if (answers.colour === "Navy" || (answers.colour === "Black" && answers.occasion === "Office")) return "Silver tone";
  if (answers.colour === "Pastel Pink" || answers.colour === "Ivory") return "Rose tone";
  return "Gold tone";
}
