import { useTranslation } from "react-i18next";
import { VehiclesTab } from "../../screens/VehiclesTab";
import { useGarage } from "../../state/session";
import { Screen } from "../../ui/kit";

/** Vehicles tab: search by plate, phone or name; recent vehicles; add a vehicle. */
export default function Vehicles() {
  const { t } = useTranslation();
  const garage = useGarage();
  if (!garage) return null;
  return (
    <Screen title={t("tabs.vehicles")} back={false}>
      <VehiclesTab garage={garage} />
    </Screen>
  );
}
