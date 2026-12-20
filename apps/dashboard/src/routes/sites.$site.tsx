import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Home } from "@/features/home/Home";
export const Route = createFileRoute("/sites/$site")({ component: ChooseWorkspace });
function ChooseWorkspace() {
  const { site } = Route.useParams();
  return site === "annan" || site === "hualien" ? (
    <Home place={site} />
  ) : (
    <Navigate to="/" replace />
  );
}
