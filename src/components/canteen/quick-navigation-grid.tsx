import { LinkButton } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  ArrowRightIcon,
  ClipboardListIcon,
  SettingsIcon,
  TicketIcon,
  UtensilsIcon,
} from "@/components/ui/icons";

const QUICK_LINKS = [
  {
    title: "Manage Orders",
    description: "View the canteen order queue and kitchen preparation summary.",
    href: "/canteen/orders",
    icon: ClipboardListIcon,
  },
  {
    title: "Pickup Counter",
    description: "Verify tokens, collect cash/UPI, and hand over ready orders.",
    href: "/canteen/pickup",
    icon: TicketIcon,
  },
  {
    title: "Manage Menu",
    description: "Organize categories, food availability, pricing, and stock.",
    href: "/canteen/menu",
    icon: UtensilsIcon,
  },
  {
    title: "Canteen Settings",
    description: "Review ordering hours, pickup windows, and slot capacity.",
    href: "/canteen/settings",
    icon: SettingsIcon,
  },
];

export function QuickNavigationGrid() {
  return (
    <section aria-label="Quick navigation" className="space-y-3">
      <h2 className="text-base font-semibold tracking-tight text-stone-900">
        Quick Navigation
      </h2>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {QUICK_LINKS.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.href} className="flex flex-col justify-between">
              <CardHeader className="pb-2">
                <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <Icon className="h-5 w-5" />
                </div>
                <CardTitle>{item.title}</CardTitle>
                <CardDescription>{item.description}</CardDescription>
              </CardHeader>
              <CardContent className="pt-2">
                <LinkButton
                  href={item.href}
                  variant="outline"
                  className="min-h-[44px] w-full justify-between"
                >
                  <span>Open {item.title}</span>
                  <ArrowRightIcon className="h-4 w-4" />
                </LinkButton>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
