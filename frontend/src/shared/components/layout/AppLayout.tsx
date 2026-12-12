import { useState } from "react";
import { Outlet } from "react-router-dom";

import Header from "./Header";
import Sidebar from "./Sidebar";

const AppLayout = () => {
  // Sur téléphone et tablette, le menu latéral devient un tiroir ouvert par le bouton ☰.
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="flex h-dvh overflow-hidden bg-[#f4f6fb] text-slate-900">
      <Sidebar open={menuOpen} onClose={() => setMenuOpen(false)} />

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header onMenu={() => setMenuOpen(true)} />

        <main className="min-h-0 flex-1 overflow-y-auto bg-[#f4f6fb] p-4 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export default AppLayout;