import { db } from "./dto";

export interface NavigationItem {
  id: string;
  label: string;
  name: string;
  slug: string;
  url: string;
  type: string;
  icon: string;
  description: string;
  order: number;
  isVisible: boolean;
  isExpanded: boolean;
  parentId: string | null;
  children: NavigationItem[];
}

export interface NavigationResponse {
  count: number;
  id: string;
  site: {
    id: string;
    name: string;
    domain: string;
  };
  updatedAt: Date;
  navigation: NavigationItem[];
}

export async function getNavigation(siteId: string): Promise<NavigationItem[]> {
  try {
    const result = await db.function<NavigationResponse>("fn::api_get_navigation", [siteId]);

    // The result might be wrapped or returned directly depending on the surrealdb client version and setup.
    // Based on siteService.ts, it seems to return the object directly or we need to handle it.
    // siteService.ts uses: const result = await db.function(...)
    // and accesses result.id.id.

    // If the function returns the object structure described by the user:
    if (result && result.navigation) {
      // Sort by order if needed, though usually DB might return sorted. 
      // Let's assume the array is what we need.
      return result.navigation.sort((a, b) => a.order - b.order).filter((item) => item.isVisible);
    }

    return [];
  } catch (error) {
    console.error("Error fetching navigation:", error);
    return [];
  }
}
