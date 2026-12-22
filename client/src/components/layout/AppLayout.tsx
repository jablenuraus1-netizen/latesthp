import React, { useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { SidebarRail } from './SidebarRail';
import { TopBar } from './TopBar';
import { MobileDock } from './MobileDock';

export function AppLayout() {
  const location = useLocation();
  const mainRef = useRef<HTMLElement | null>(null);

  // Scroll main pane and window back to top whenever route changes
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, left: 0 });
    window.scrollTo({ top: 0, left: 0 });
  }, [location.pathname, location.search]);

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#F6F3EC] text-[#232A3F] dark:bg-[#141824] dark:text-[#EEF0F6]">
      <SidebarRail />

      <div className="flex flex-1 flex-col min-w-0 h-full overflow-hidden">
        <TopBar />

        <main
          ref={mainRef}
          className="flex-1 overflow-y-auto overflow-x-hidden hms-scroll px-4 md:px-6 pt-2 pb-24 md:pb-8"
        >
          <div className="mx-auto w-full max-w-[1600px] min-w-0">
            <Outlet />
          </div>
        </main>
      </div>

      <MobileDock />
    </div>
  );
}
