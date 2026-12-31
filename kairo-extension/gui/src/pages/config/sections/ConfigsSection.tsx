import { Button, Card, EmptyState } from "../../../components/ui";
import { useAuth } from "../../../context/Auth";
import { useAppSelector } from "../../../redux/hooks";
import { ConfigHeader } from "../components/ConfigHeader";

export function ConfigsSection() {
  const { refreshProfiles } = useAuth();
  const errors = useAppSelector((state) => state.config.configError);

  return (
    <>
      <ConfigHeader title="Problems" />
      <Card>
        {errors?.length ? (
          errors.map((error, index) => (
            <div
              key={index}
              className={`my-1 break-all rounded px-2 py-1 text-xs ${error.fatal ? "text-error bg-error/10" : "text-warning"}`}
            >
              {error.message.split("\n")[0]}
            </div>
          ))
        ) : (
          <EmptyState message="No problems found." />
        )}
        <Button onClick={() => refreshProfiles("Reload from problems page")}>
          Reload
        </Button>
      </Card>
    </>
  );
}
