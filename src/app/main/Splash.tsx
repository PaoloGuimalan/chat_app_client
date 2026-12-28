import ChatterloopLogo from "../../assets/imgs/chatterloop.png";
import ChatterloopDarkLogo from "../../assets/imgs/chatterloop-dark-transparent.png";
import { useTheme } from "@/reusables/design";
import "./Splash.css";

export default function Splash() {
  const { theme } = useTheme();
  const logo = theme === "dark" ? ChatterloopDarkLogo : ChatterloopLogo;

  return (
    <main
      className="cl-splash"
      data-theme={theme}
      aria-label="Loading Chatterloop"
      aria-busy="true"
    >
      <div>
        <img className="cl-splash-logo" src={logo} alt="" width={120} height={120} />
        <h1>Chatterloop</h1>
        <p>Link · Share · Explore</p>
      </div>
    </main>
  );
}
