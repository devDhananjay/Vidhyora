"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { returnRequestSchema, type ReturnRequestInput } from "@/lib/validations/return";
import { createReturnRequest } from "@/actions/orders/return-request";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ImageUpload } from "@/components/shared/image-upload";
import { formatCurrency } from "@/lib/utils";
import { AlertCircle, CheckCircle } from "lucide-react";
import { appAlert } from "@/components/shared/app-dialog";

type DecimalLike = number | string | { toString(): string };

type ReturnRequestFormProps = {
  orderItem: {
    id: string;
    productName: string;
    quantity: number;
    price: DecimalLike;
    total: DecimalLike;
    variantLabel?: string | null;
    product?: { thumbnail?: string | null } | null;
  };
  order: {
    id: string;
    orderNumber: string;
  };
  eligibility: {
    canReturn: boolean;
    canReplace: boolean;
    reason?: string;
  };
};

export function ReturnRequestForm({ orderItem, order, eligibility }: ReturnRequestFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [images, setImages] = useState<string[]>([]);

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    watch,
  } = useForm<ReturnRequestInput>({
    resolver: zodResolver(returnRequestSchema),
    defaultValues: {
      orderItemId: orderItem.id,
      type: eligibility.canReturn ? "RETURN" : "REPLACEMENT",
    },
  });

  const selectedType = watch("type");

  const onSubmit = async (data: ReturnRequestInput) => {
    startTransition(async () => {
      const result = await createReturnRequest({
        ...data,
        images,
      });

      if (result.success) {
        await appAlert("Return/replacement request submitted successfully!", {
          variant: "success",
        });
        router.push(`/orders/${order.id}`);
        router.refresh();
      } else {
        await appAlert(result.error, { variant: "error" });
      }
    });
  };

  // If not eligible, show message
  if (!eligibility.canReturn && !eligibility.canReplace) {
    return (
      <Card className="mt-6">
        <CardContent className="py-12 text-center">
          <AlertCircle className="mx-auto mb-4 size-12 text-yellow-600" />
          <h3 className="mb-2 font-serif text-2xl text-brand">Not Eligible</h3>
          <p className="text-muted-foreground">
            {eligibility.reason || "This item is not eligible for return or replacement"}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="mt-6 space-y-6">
      {/* Order Item Info */}
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal text-brand">
            Item Details
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex gap-4">
            {orderItem.product?.thumbnail && (
              <div className="relative size-20 shrink-0 overflow-hidden rounded">
                <Image
                  src={orderItem.product.thumbnail}
                  alt={orderItem.productName}
                  fill
                  className="object-cover"
                />
              </div>
            )}
            <div>
              <h4 className="font-semibold">{orderItem.productName}</h4>
              <p className="text-sm text-muted-foreground">
                Quantity: {orderItem.quantity} × {formatCurrency(Number(orderItem.price))}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Request Type */}
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal text-brand">Request Type</CardTitle>
        </CardHeader>
        <CardContent>
          <RadioGroup
            onValueChange={(value: "RETURN" | "REPLACEMENT") => setValue("type", value)}
            defaultValue={selectedType}
          >
            {eligibility.canReturn && (
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="RETURN" id="return" />
                <Label htmlFor="return" className="cursor-pointer">
                  <div className="font-medium">Return for Refund</div>
                  <div className="text-sm text-muted-foreground">
                    Get a full refund for this item
                  </div>
                </Label>
              </div>
            )}
            {eligibility.canReplace && (
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="REPLACEMENT" id="replacement" />
                <Label htmlFor="replacement" className="cursor-pointer">
                  <div className="font-medium">Request Replacement</div>
                  <div className="text-sm text-muted-foreground">
                    Get a replacement for this item
                  </div>
                </Label>
              </div>
            )}
          </RadioGroup>
        </CardContent>
      </Card>

      {/* Reason */}
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal text-brand">Reason</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <Label htmlFor="reason">Select Reason *</Label>
            <NativeSelect
              id="reason"
              wrapperClassName="mt-2"
              {...register("reason")}
            >
              <option value="">Choose a reason...</option>
              <option value="Defective or damaged">Defective or damaged</option>
              <option value="Wrong item received">Wrong item received</option>
              <option value="Item not as described">Item not as described</option>
              <option value="Size/fit issues">Size/fit issues</option>
              <option value="Changed mind">Changed mind</option>
              <option value="Other">Other</option>
            </NativeSelect>
            {errors.reason && (
              <p className="mt-1 text-sm text-destructive">{errors.reason.message}</p>
            )}
          </div>

          <div>
            <Label htmlFor="description">Detailed Description *</Label>
            <Textarea
              id="description"
              {...register("description")}
              placeholder="Please provide details about the issue..."
              rows={6}
              className="mt-2"
            />
            <p className="mt-1 text-xs text-muted-foreground">
              Minimum 20 characters. Be as detailed as possible.
            </p>
            {errors.description && (
              <p className="mt-1 text-sm text-destructive">{errors.description.message}</p>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Upload Images */}
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl font-normal text-brand">Upload Images (Optional)</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="mb-4 text-sm text-muted-foreground">
            Upload photos showing the issue (if applicable)
          </p>
          <ImageUpload
            value={images}
            onChange={setImages}
            maxFiles={5}
            maxSize={5}
            enableEditor={false}
          />
        </CardContent>
      </Card>

      {/* Important Information */}
      <div className="rounded-xl border border-[#ead9c4] bg-[#faf6f0] p-4">
        <h4 className="mb-2 font-medium text-[#8b2e2e]">
          Important Information
        </h4>
        <ul className="space-y-1 text-sm text-neutral-700">
          <li>• Your request will be reviewed within 24-48 hours</li>
          <li>• You&apos;ll receive an email notification once reviewed</li>
          <li>• Please keep the item in its original condition and packaging</li>
          <li>• Refunds will be processed within 5-7 business days after approval</li>
        </ul>
      </div>

      {/* Submit Button */}
      <div className="flex justify-end gap-4">
        <Button
          type="button"
          variant="outline"
          onClick={() => router.back()}
          disabled={isPending}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? "Submitting..." : "Submit Request"}
        </Button>
      </div>
    </form>
  );
}
