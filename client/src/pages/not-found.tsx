import { Card, CardContent } from "@/components/ui/card";
import { AlertCircle } from "lucide-react";
import { getStatusTextClass } from "@/lib/status-semantics";

export default function NotFound() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-not-found-page">
      <Card className="w-full max-w-md mx-4">
        <CardContent className="pt-6">
          <div className="flex mb-4 gap-2">
            <AlertCircle className={`h-8 w-8 ${getStatusTextClass("error")}`} />
            <h1 className="text-ui-2xl font-bold text-not-found-title">
              404 Page Not Found
            </h1>
          </div>

          <p className="mt-4 text-ui-sm text-not-found-text">
            Did you forget to add the page to the router?
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
