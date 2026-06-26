import { PUBLIC_STORAGE } from "astro:env/client";
import { DateTime } from "luxon";

export function urlArticle(id: string | any, slug: string, category: string) {
  let cleanId = id;
  // Handle potential object ID from SurrealDB or other sources
  if (typeof id === 'object' && id !== null) {
    cleanId = id.toString();
  }

  // Ensure it's a string
  const idString = String(cleanId);

  // Fallback if ID is missing or "undefined" string
  if (!cleanId || idString === "undefined" || idString === "null") {
    return `/${category}/${slug}`;
  }

  return `/${category}/${idString.replace('post:', '')}/${slug}`;
}

export const uriImage = (
  path: string | null | undefined,
  width?: number,
  height?: number
) => {
  if (!path || path === "null" || path === "undefined" || path === "") {
    return "/images/avatar.jpg";
  }
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }
  const storageUrl = (PUBLIC_STORAGE || "").replace(/\/$/, "");
  const cleanPath = (path.startsWith("/") ? path : `/${path}`).replace("/pwi", "");

  if (width !== undefined || height !== undefined) {
    const w = width ?? 0;
    const h = height ?? 0;
    // Remove /pwi from the storageUrl base if present, as /fit/ sits at the root
    const baseUrl = storageUrl.replace(/\/pwi\/?$/, "");
    return `${baseUrl}/fit/${w}:${h}${cleanPath}`;
  }

  return `${storageUrl}${cleanPath}`;
};

export const getYouTubeThumbnail = (url: string) => {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  const result = (match && match[2].length === 11)
    ? `https://img.youtube.com/vi/${match[2]}/hqdefault.jpg`
    : null;
  return result;
};

export const getYouTubeId = (url: string) => {
  if (!url) return null;
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.match(regExp);
  return (match && match[2].length === 11) ? match[2] : null;
};

export const slugify = (text: string) => {
  return text
    .toString()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\w\-]+/g, '')
    .replace(/\-\-+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
};

export function formatDate(date: string) {
  return DateTime.fromISO(date, { zone: "Asia/Jakarta", locale: "id-ID" }).toFormat("dd LLLL yyyy");
}

export const statusLabel = (status: string | undefined | null) => {
  if (status === "APPROVED") return "AKTIF";
  if (status === "PENDING") return "PROSES";
  if (status === "REJECTED") return "GUGUR";
  return "-";
};