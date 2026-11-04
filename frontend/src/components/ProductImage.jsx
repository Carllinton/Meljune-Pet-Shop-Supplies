import { useMemo, useState } from "react";

// Product photos are already uploaded by the Products page and served by Express.
// VITE_API_URL may be an absolute URL (http://localhost:5000/api) or a local /api path.
function resolveImageUrl(image) {
  if (!image || typeof image !== "string") return "";
  const path = image.trim();
  if (!path) return "";
  if (/^https?:\/\//i.test(path)) return path;
  if (/^(data:|blob:)/i.test(path)) return "";

  const baseUrl = import.meta.env.VITE_API_URL || "http://localhost:5000/api";
  const origin = new URL(baseUrl, window.location.origin).origin;
  return `${origin}/${path.replace(/^\/+/, "")}`;
}

function getPlaceholder(product) {
  const text = `${product?.name || ""} ${product?.category_name || ""} ${product?.brand || ""}`.toLowerCase();
  if (/toy|ball|chew|plush|rope|play/.test(text)) return "toys";
  if (/litter|sand|pad|diaper|clean|hygiene|poop/.test(text)) return "hygiene";
  if (/shampoo|groom|brush|comb|conditioner|soap|bath/.test(text)) return "grooming";
  if (/collar|leash|harness|cage|carrier|bowl|bed|accessor/.test(text)) return "accessories";
  if (/vitamin|supplement|medicine|treat|health|vet/.test(text)) return "health";
  if (/food|kibble|feed|dog|cat|fish|bird|rabbit|tuna|chicken/.test(text)) return "food";
  return "general";
}

export default function ProductImage({ product, className = "", loading = "lazy" }) {
  const photoUrl = useMemo(() => resolveImageUrl(product?.image), [product?.image]);
  const placeholder = `/product-placeholders/${getPlaceholder(product)}.svg`;
  const [failedUrl, setFailedUrl] = useState("");
  const failed = Boolean(photoUrl) && failedUrl === photoUrl;

  return (
    <span className={`pos2-product-visual ${className} ${!photoUrl || failed ? "is-placeholder" : ""}`}>
      <img
        src={photoUrl && !failed ? photoUrl : placeholder}
        alt={photoUrl && !failed ? product?.name || "Product photo" : `${product?.name || "Product"} illustration`}
        loading={loading}
        onError={() => {
          if (!failed) setFailedUrl(photoUrl);
        }}
      />
    </span>
  );
}
