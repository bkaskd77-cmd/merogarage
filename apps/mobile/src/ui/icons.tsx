import { Platform, type ColorValue } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

/** Simple line icons (no icon font: keeps the app small). Decorative: screen readers use the button label. */
export type IconName = "today" | "jobs" | "vehicles" | "dues" | "settings" | "plus" | "search" | "back" | "phone" | "camera" | "share" | "check";

// Hidden from screen readers. Phones use the two React Native props; the web preview needs aria-hidden instead.
const hidden = Platform.OS === "web" ? { "aria-hidden": true } : { accessibilityElementsHidden: true, importantForAccessibility: "no-hide-descendants" as const };

export function Icon({ name, color, size = 24, strokeWidth = 2 }: { name: IconName; color: ColorValue; size?: number; strokeWidth?: number }) {
  const p = { stroke: color, strokeWidth, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, fill: "none" };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" {...hidden}>
      {name === "today" ? (
        <>
          <Rect {...p} x={3} y={5} width={18} height={16} rx={2} />
          <Path {...p} d="M3 10h18M8 3v4M16 3v4M8 15h3" />
        </>
      ) : null}
      {name === "jobs" ? <Path {...p} d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" /> : null}
      {name === "vehicles" ? (
        <>
          <Circle {...p} cx={6} cy={17} r={3} />
          <Circle {...p} cx={18} cy={17} r={3} />
          <Path {...p} d="M9 17h6M6 14l3-6h5l4 6" />
        </>
      ) : null}
      {name === "dues" ? (
        <>
          <Rect {...p} x={3} y={6} width={18} height={13} rx={2} />
          <Path {...p} d="M3 10h18M16 15h2" />
        </>
      ) : null}
      {name === "settings" ? <Path {...p} d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" /> : null}
      {name === "plus" ? <Path {...p} d="M12 5v14M5 12h14" /> : null}
      {name === "search" ? (
        <>
          <Circle {...p} cx={11} cy={11} r={7} />
          <Path {...p} d="M20 20l-3.5-3.5" />
        </>
      ) : null}
      {name === "back" ? <Path {...p} d="M15 18l-6-6 6-6" /> : null}
      {name === "phone" ? (
        <Path
          {...p}
          d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"
        />
      ) : null}
      {name === "camera" ? (
        <>
          <Path {...p} d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
          <Circle {...p} cx={12} cy={13} r={4} />
        </>
      ) : null}
      {name === "share" ? <Path {...p} d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" /> : null}
      {name === "check" ? <Path {...p} d="M20 6L9 17l-5-5" /> : null}
    </Svg>
  );
}
