export const prerender = false;

export async function GET({ request }) {
  const domainEnv = import.meta.env.DOMAIN;
  const baseUrl = domainEnv.startsWith("http") ? domainEnv : `https://${domainEnv}`;

  const robotsTxt = `User-agent: *
Allow: /

Sitemap: ${baseUrl}/sitemap.xml
`;

  return new Response(robotsTxt, {
    headers: {
      "Content-Type": "text/plain",
    },
  });
}
