import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LogIn, LogOut, User } from 'lucide-react';
import { T, L } from '../lib/i18n.js';
import { uName, minName, ROLE_LBL } from '../lib/format.js';

/**
 * Responsive sticky navbar that measures actual available width against the
 * rendered controls so labels cleanly fall back to icons before ever clipping.
 */
export default function Navbar({ lang, setLang, user, role, nav, current, setView, onAuth, onLogout }) {
  const innerRef = useRef(null);
  const brandFullRef = useRef(null);
  const brandTitleRef = useRef(null);
  const actionsFullRef = useRef(null);
  const actionsCompactRef = useRef(null);
  const navFullRef = useRef(null);

  const [layout, setLayout] = useState({
    brandMode: 'title',
    actionsMode: 'compact',
    navMode: nav.length > 1 ? 'row-full' : 'none',
  });

  const measure = useCallback(() => {
    const inner = innerRef.current;
    if (!inner) return;
    const W = inner.clientWidth - 2;
    if (W <= 0) return;

    const wBrandFull = brandFullRef.current?.getBoundingClientRect().width || 0;
    const wBrandTitle = brandTitleRef.current?.getBoundingClientRect().width || 0;
    const wActionsFull = actionsFullRef.current?.getBoundingClientRect().width || 0;
    const wActionsCompact = actionsCompactRef.current?.getBoundingClientRect().width || 0;
    const wNavFull = navFullRef.current?.getBoundingClientRect().width || 0;
    const gap = 16;
    const hasNav = nav.length > 1;

    let next;
    if (hasNav && wBrandFull + gap + wNavFull + gap + wActionsFull <= W) {
      next = { brandMode: 'full', actionsMode: 'full', navMode: 'inline' };
    } else if (hasNav && wBrandTitle + gap + wNavFull + gap + wActionsFull <= W) {
      next = { brandMode: 'title', actionsMode: 'full', navMode: 'inline' };
    } else {
      let brandMode = 'icon';
      let actionsMode = 'compact';
      if (wBrandFull + gap + wActionsFull <= W) {
        brandMode = 'full';
        actionsMode = 'full';
      } else if (wBrandTitle + gap + wActionsFull <= W) {
        brandMode = 'title';
        actionsMode = 'full';
      } else if (wBrandTitle + gap + wActionsCompact <= W) {
        brandMode = 'title';
        actionsMode = 'compact';
      }
      const navMode = !hasNav ? 'none' : wNavFull <= W ? 'row-full' : 'row-icon';
      next = { brandMode, actionsMode, navMode };
    }

    setLayout((prev) =>
      prev.brandMode === next.brandMode && prev.actionsMode === next.actionsMode && prev.navMode === next.navMode
        ? prev
        : next
    );
  }, [nav.length]);

  useLayoutEffect(() => {
    measure();
  }, [measure, lang, user, role, nav]);

  useEffect(() => {
    const el = innerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => measure());
    ro.observe(el);
    let alive = true;
    document.fonts?.ready?.then(() => { if (alive) measure(); });
    return () => { alive = false; ro.disconnect(); };
  }, [measure]);

  const ministryTitle = T('خدمة وسائل الإيضاح', 'Teaching Aids Ministry');
  const churchTitle = T('كنيسة مار مرقس الرسول بالجيزة', 'St. Mark Church – Giza');

  const renderBrand = (mode, asProbe = false) => {
    const Tag = asProbe ? 'div' : 'button';
    return (
      <Tag
        {...(asProbe ? {} : { onClick: () => setView('catalog'), title: ministryTitle, 'aria-label': ministryTitle })}
        className={`flex items-center gap-2 sm:gap-2.5 text-start shrink-0 ${asProbe ? 'whitespace-nowrap' : ''}`}
      >
        <img
          src="/logo.jpg"
          alt={asProbe ? '' : T('شعار خدمة وسائل الإيضاح', 'Ministry logo')}
          className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white shrink-0"
        />
        {mode !== 'icon' && (
          <span className="whitespace-nowrap">
            {mode === 'full' && (
              <span className="block text-[11px] opacity-80 leading-tight">{churchTitle}</span>
            )}
            <span className="block text-sm sm:text-base font-extrabold leading-tight">{ministryTitle}</span>
          </span>
        )}
      </Tag>
    );
  };

  const renderNav = (mode, asProbe = false) => {
    if (nav.length <= 1 || mode === 'none') return null;
    const isRow = mode === 'row-full' || mode === 'row-icon';
    const iconOnly = mode === 'row-icon';
    const ItemTag = asProbe ? 'div' : 'button';
    return (
      <nav
        aria-label={asProbe ? undefined : T('التنقل الرئيسي', 'Main navigation')}
        className={`flex gap-1 ${
          asProbe
            ? 'whitespace-nowrap'
            : isRow
              ? 'order-last w-full border-t border-white/10 pt-1'
              : ''
        }`}
      >
        {nav.map(([k, l, Ic]) => (
          <ItemTag
            key={k}
            {...(asProbe
              ? {}
              : {
                  onClick: () => setView(k),
                  title: l,
                  'aria-label': l,
                  'aria-current': current === k ? 'page' : undefined,
                })}
            className={`shrink-0 min-h-[34px] sm:min-h-[38px] rounded-lg sm:rounded-xl font-bold flex items-center gap-1 sm:gap-1.5 whitespace-nowrap ${
              iconOnly ? 'flex-1 justify-center px-2' : 'px-2 sm:px-3 text-xs sm:text-[14px]'
            } ${!asProbe && current === k ? 'bg-white/15 text-white' : 'text-white/80 hover:text-white'}`}
          >
            <Ic size={iconOnly ? 18 : 16} />
            {!iconOnly && <span>{l}</span>}
          </ItemTag>
        ))}
      </nav>
    );
  };

  const renderActions = (mode, asProbe = false) => {
    const full = mode === 'full';
    const BtnTag = asProbe ? 'div' : 'button';
    return (
      <div className={`flex items-center gap-1.5 sm:gap-2 shrink-0 ${asProbe ? 'whitespace-nowrap' : 'ms-auto'}`}>
        <div className="flex rounded-lg sm:rounded-xl border border-white/25 p-0.5" role={asProbe ? undefined : 'group'} aria-label={asProbe ? undefined : 'Language'}>
          <BtnTag
            {...(asProbe ? {} : { onClick: () => setLang('en') })}
            className={`px-2 sm:px-2.5 min-h-[28px] sm:min-h-[34px] rounded-md sm:rounded-lg font-bold text-xs sm:text-[13px] flex items-center ${lang === 'en' ? 'bg-white text-brand-800' : ''}`}
          >
            {full ? 'English' : 'EN'}
          </BtnTag>
          <BtnTag
            {...(asProbe ? {} : { onClick: () => setLang('ar') })}
            className={`px-2 sm:px-2.5 min-h-[28px] sm:min-h-[34px] rounded-md sm:rounded-lg font-bold text-xs sm:text-[13px] flex items-center ${lang === 'ar' ? 'bg-white text-brand-800' : ''}`}
          >
            {full ? 'عربي' : 'ع'}
          </BtnTag>
        </div>
        {user ? (
          <>
            <BtnTag
              {...(asProbe
                ? {}
                : {
                    onClick: () => setView('profile'),
                    title: T('حسابي', 'My profile'),
                    'aria-label': T('حسابي', 'My profile'),
                    'aria-current': current === 'profile' ? 'page' : undefined,
                  })}
              className={`min-h-[34px] sm:min-h-[38px] rounded-full border flex items-center gap-2 text-[13px] text-start hover:bg-white/10 ${
                full ? 'ps-1 pe-2.5' : 'p-0.5'
              } ${!asProbe && current === 'profile' ? 'border-white bg-white/15' : 'border-white/25'}`}
            >
              <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-brand grid place-items-center shrink-0">
                <User size={16} />
              </span>
              {full && (
                <span className="max-w-[150px] lg:max-w-[180px]">
                  <b className="block leading-tight truncate">{uName(user)}</b>
                  <span className="block text-[11px] opacity-80 leading-tight truncate">
                    {L(ROLE_LBL[role])}
                    {role !== 'admin' && user.gradegroup ? ' · ' + minName(user.gradegroup) : ''}
                  </span>
                </span>
              )}
            </BtnTag>
            <BtnTag
              {...(asProbe
                ? {}
                : {
                    onClick: onLogout,
                    title: T('خروج', 'Sign out'),
                    'aria-label': T('خروج', 'Sign out'),
                  })}
              className={`min-h-[34px] sm:min-h-[38px] rounded-lg sm:rounded-xl border border-white/25 text-[13px] sm:text-[14px] font-bold flex items-center gap-1.5 hover:bg-white/10 ${
                full ? 'px-2.5' : 'px-2'
              }`}
            >
              <LogOut size={16} />
              {full && <span>{T('خروج', 'Sign out')}</span>}
            </BtnTag>
          </>
        ) : (
          <BtnTag
            {...(asProbe ? {} : { onClick: onAuth })}
            className={`min-h-[34px] sm:min-h-[38px] rounded-lg sm:rounded-xl bg-brand hover:bg-brand-700 text-xs sm:text-[14px] font-bold flex items-center gap-1.5 ${
              full ? 'px-3.5' : 'px-2.5'
            }`}
          >
            <LogIn size={16} />
            <span>{full ? T('دخول / حساب جديد', 'Sign in / Register') : T('دخول', 'Sign in')}</span>
          </BtnTag>
        )}
      </div>
    );
  };

  return (
    <header className="bg-brand-800 text-white sticky top-0 z-40">
      {/* Off-screen width probes that measure natural sizes without affecting layout or scrollbars */}
      <div aria-hidden="true" className="fixed top-0 left-0 w-0 h-0 overflow-hidden invisible pointer-events-none">
        <div ref={brandFullRef} className="w-max">{renderBrand('full', true)}</div>
        <div ref={brandTitleRef} className="w-max">{renderBrand('title', true)}</div>
        <div ref={actionsFullRef} className="w-max">{renderActions('full', true)}</div>
        <div ref={actionsCompactRef} className="w-max">{renderActions('compact', true)}</div>
        {nav.length > 1 && <div ref={navFullRef} className="w-max">{renderNav('row-full', true)}</div>}
      </div>

      <div className="max-w-[1240px] mx-auto px-2.5 sm:px-4 py-1.5 sm:py-2">
        <div ref={innerRef} className="w-full flex flex-wrap items-center gap-x-2 sm:gap-x-3 gap-y-1">
          {renderBrand(layout.brandMode)}
          {renderNav(layout.navMode)}
          {renderActions(layout.actionsMode)}
        </div>
      </div>
    </header>
  );
}
