import { absoluteUrl } from "@/lib/site";

/** /sitemap-index.xml: the old address of the sitemap index, which is now /sitemap.xml. */
export function GET() {
  return Response.redirect(absoluteUrl("/sitemap.xml"), 301);
}
