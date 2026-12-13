import { z } from "zod";

export const faceShapeGuide = [
  { name: "Oval", item: "hoops", style: "Small or medium hoops", tip: "Start with medium hoops or studs. Add one more prominent piece when your neckline is simple." },
  { name: "Round", item: "drops", style: "Slim drop earrings", tip: "A slim drop draws the eye vertically. Try a length that clears the neckline and remains comfortable." },
  { name: "Square", item: "hoops", style: "Rounded hoops", tip: "Curved shapes add a soft line beside the jaw. Compare small hoops with rounded drops." },
  { name: "Heart-shaped", item: "drops", style: "Teardrop earrings", tip: "A drop with a wider base draws attention toward the lower face. Pair it with a simpler necklace." },
  { name: "Long", item: "studs", style: "Broad studs", tip: "Broad studs or short hoops add width without extending the silhouette. Try the look with your usual hairstyle." },
  { name: "Diamond-shaped", item: "studs", style: "Compact studs", tip: "Compact studs keep the focus around the cheekbones. Short rounded drops are another option." },
] as const;

const quizStyle = ["Minimal", "Classic", "Statement"] as const;
const quizOccasion = ["Daily", "Office", "Party", "Wedding"] as const;
const quizColour = ["Any", "Gold", "Silver", "Rose", "Black"] as const;
const quizMaterial = ["Any", "Stainless Steel", "Sterling Silver"] as const;
const quizBudget = ["500", "1000", "2000", "5000"] as const;
const quizType = ["earrings", "rings", "necklaces", "bracelets", "bangles"] as const;
const quizUsage = ["Most days", "A few days a week", "Occasions only"] as const;

export const styleQuizSchema = z.object({
  style: z.enum(quizStyle),
  occasion: z.enum(quizOccasion),
  colour: z.enum(quizColour),
  material: z.enum(quizMaterial),
  budget: z.enum(quizBudget),
  jewelleryType: z.enum(quizType),
  usage: z.enum(quizUsage),
});

export const styleQuizQuestions = [
  { key: "style", label: "Style preference", options: quizStyle },
  { key: "occasion", label: "Occasion", options: quizOccasion },
  { key: "colour", label: "Preferred colour", options: quizColour },
  { key: "material", label: "Material", options: quizMaterial },
  { key: "budget", label: "Maximum budget", options: quizBudget },
  { key: "jewelleryType", label: "Jewellery type", options: quizType },
  { key: "usage", label: "How often will you wear it?", options: quizUsage },
] as const;

export function describeQuizStyle(answers: z.infer<typeof styleQuizSchema>) {
  const descriptions = {
    Minimal: "Try small-scale shapes and a clean finish",
    Classic: "Try familiar shapes you can pair with several outfits",
    Statement: "Pick one bold shape and keep other pieces quieter",
  };
  const cadence = {
    "Most days": "Look for a comfortable fit and straightforward care.",
    "A few days a week": "Choose a piece you can wear on its own or layer.",
    "Occasions only": "Check how the piece sits with the neckline and fabric you will wear.",
  };
  return {
    name: `${answers.style} style for ${answers.occasion.toLowerCase()} wear`,
    description: `${descriptions[answers.style]} in ${answers.jewelleryType}. ${cadence[answers.usage]}`,
  };
}
