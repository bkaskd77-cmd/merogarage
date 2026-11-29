import { formatBs, nepalDateBs } from "@garage/core";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { uiLang } from "../../lib/format";
import { JobsTab } from "../../screens/JobsTab";
import { useGarage } from "../../state/session";
import { Fab, IconButton, Screen } from "../../ui/kit";

/** Jobs tab: today's BS date and garage name on top, open jobs, "+ New job" button. */
export default function Jobs() {
  const { t, i18n } = useTranslation();
  const lang = uiLang(i18n.language);
  const garage = useGarage();
  if (!garage) return null;
  const today = nepalDateBs(new Date());
  return (
    <Screen
      title={garage.orgName}
      subtitle={today ? formatBs(today, lang) : undefined}
      back={false}
      right={<IconButton icon="search" label={t("home.search")} onPress={() => router.navigate("/vehicles")} />}
      fab={<Fab label={t("job.fabNewJob")} onPress={() => router.push("/job/new")} />}
    >
      <JobsTab garage={garage} />
    </Screen>
  );
}
