"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { MessageCircleQuestion, Send, ShieldCheck } from "lucide-react";
import {
  answerProductQuestion,
  askProductQuestion,
  type ProductQuestionItem,
} from "@/actions/products/product-questions";
import { Button } from "@/components/ui/button";
import { appAlert } from "@/components/shared/app-dialog";

type ProductQAProps = {
  productId: string;
  productSlug: string;
  initialQuestions: ProductQuestionItem[];
  isSignedIn: boolean;
  canAnswer: boolean;
};

export function ProductQA({
  productId,
  productSlug,
  initialQuestions,
  isSignedIn,
  canAnswer,
}: ProductQAProps) {
  const [questions, setQuestions] = useState<ProductQuestionItem[]>(initialQuestions);
  const [questionText, setQuestionText] = useState("");
  const [answeringId, setAnsweringId] = useState<string | null>(null);
  const [answerText, setAnswerText] = useState("");
  const [pending, startTransition] = useTransition();

  function handleAsk(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = questionText.trim();
    if (trimmed.length < 8) return;

    startTransition(async () => {
      const result = await askProductQuestion({
        productId,
        question: trimmed,
      });
      if (result.success) {
        setQuestions((prev) => [result.data, ...prev]);
        setQuestionText("");
      } else {
        await appAlert(result.error, { variant: "error" });
      }
    });
  }

  function handleAnswer(questionId: string) {
    const trimmed = answerText.trim();
    if (trimmed.length < 4) return;

    startTransition(async () => {
      const result = await answerProductQuestion({
        questionId,
        answer: trimmed,
      });
      if (result.success) {
        setQuestions((prev) =>
          prev.map((q) =>
            q.id === questionId
              ? {
                  ...q,
                  answer: result.data.answer,
                  answeredAt: result.data.answeredAt,
                  answeredByRole: "SELLER",
                }
              : q,
          ),
        );
        setAnsweringId(null);
        setAnswerText("");
      } else {
        await appAlert(result.error, { variant: "error" });
      }
    });
  }

  return (
    <section id="product-qa" className="mt-14 scroll-mt-24">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-serif text-2xl text-brand md:text-3xl">
            Questions &amp; Answers
          </h2>
          <p className="mt-1 text-sm text-neutral-600">
            Ask about plating care, clasp dimensions, weight, or gift packing.
          </p>
        </div>
        <span className="text-xs font-medium text-neutral-500">
          {questions.length} {questions.length === 1 ? "question" : "questions"}
        </span>
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-3">
        <div className="rounded-2xl border border-[#e5d9cc] bg-[#faf8f6] p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#2b1a16]">
            <MessageCircleQuestion className="size-4 text-[#8b2e2e]" />
            Have a question?
          </div>
          {isSignedIn ? (
            <form onSubmit={handleAsk} className="mt-3 space-y-3">
              <textarea
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder="Ask about finish, clasp, nickel-free comfort, or shipping..."
                className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm text-[#2b1a16] outline-none focus:border-[#8b2e2e]"
              />
              <Button
                type="submit"
                disabled={pending || questionText.trim().length < 8}
                className="w-full bg-[#8b2e2e] text-white hover:bg-[#6f2222]"
              >
                <Send className="mr-2 size-3.5" />
                {pending ? "Posting..." : "Post Question"}
              </Button>
            </form>
          ) : (
            <div className="mt-3 space-y-3 text-sm text-neutral-600">
              <p>Sign in to ask the seller or Vidyora jewellery specialists directly.</p>
              <Link
                href={`/login?callbackUrl=${encodeURIComponent(`/products/${productSlug}#product-qa`)}`}
                className="inline-flex h-10 items-center justify-center rounded-full border border-[#8b2e2e] px-5 text-xs font-semibold tracking-wide text-[#8b2e2e] uppercase transition hover:bg-[#8b2e2e] hover:text-white"
              >
                Sign in to Ask
              </Link>
            </div>
          )}
        </div>

        <div className="space-y-4 lg:col-span-2">
          {questions.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-neutral-200 px-6 py-10 text-center">
              <p className="text-sm font-medium text-[#2b1a16]">
                No customer questions yet
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                Be the first to ask about sizing, material care, or styling.
              </p>
            </div>
          ) : (
            questions.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl border border-neutral-200 bg-white p-5"
              >
                <p className="text-sm font-semibold text-[#2b1a16]">
                  Q: {item.question}
                </p>
                <p className="mt-1 text-xs text-neutral-500">
                  Asked by {item.askerName} ·{" "}
                  {new Date(item.createdAt).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </p>

                {item.answer ? (
                  <div className="mt-3 rounded-xl bg-[#faf8f6] px-4 py-3 text-sm text-neutral-700">
                    <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#8b2e2e]">
                      <ShieldCheck className="size-3.5" />
                      {item.answeredByRole === "ADMIN" ||
                      item.answeredByRole === "SUPER_ADMIN"
                        ? "Vidyora Specialist"
                        : "Seller Answer"}
                    </div>
                    <p>{item.answer}</p>
                  </div>
                ) : (
                  <p className="mt-2 text-xs italic text-neutral-400">
                    Awaiting seller response
                  </p>
                )}

                {canAnswer && !item.answer ? (
                  <div className="mt-3">
                    {answeringId === item.id ? (
                      <div className="space-y-2">
                        <textarea
                          value={answerText}
                          onChange={(e) => setAnswerText(e.target.value)}
                          rows={2}
                          placeholder="Write a helpful, accurate answer..."
                          className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm outline-none focus:border-[#8b2e2e]"
                        />
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={pending || answerText.trim().length < 4}
                            onClick={() => handleAnswer(item.id)}
                          >
                            Save Answer
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setAnsweringId(null);
                              setAnswerText("");
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setAnsweringId(item.id);
                          setAnswerText("");
                        }}
                        className="text-xs font-semibold text-[#8b2e2e] hover:underline"
                      >
                        Answer this question
                      </button>
                    )}
                  </div>
                ) : null}
              </article>
            ))
          )}
        </div>
      </div>
    </section>
  );
}
