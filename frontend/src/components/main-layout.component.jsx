import { useCallback, useContext, useState } from "react";
import { Outlet, useNavigate, useLocation } from "react-router";
import { ThemeContext, UserContext } from "../App";
import LeftSidebar from "./left-sidebar.component";
import BottomTabBar from "./bottom-tab-bar.component";
import MobileTopBar from "./mobile-top-bar.component";
import UserNavigationPanel from "./user-navigation.component";
import Avatar from "./Avatar";
import api from "../common/api";
import { useEffect } from "react";

const MainLayout = () => {

    const { userAuth: { access_token, profile_img }, setUserAuth } = useContext(UserContext);
    const [userNavPanel, setUserNavPanel] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const navigate = useNavigate();
    const location = useLocation();
    const isReadsPage = location.pathname === "/reads";
    const isDashboardOrSettings = location.pathname.startsWith("/dashboard") || location.pathname.startsWith("/settings");
    // Only the ARTICLE read drops the left sidebar for a focused, distraction-free read (its back button
    // sits inline in the title); text posts keep the normal chrome. /blog/:id serves both, and the real
    // type isn't known until the page's query resolves — so seed the first paint from the id convention
    // (text-post ids are `tp-` prefixed, see textpost.controller) and let blog.page correct it from real
    // data. Without the seed the sidebar visibly flashes in and out for ~300ms on every article load.
    const routeSaysArticle = location.pathname.startsWith("/blog/") && !location.pathname.startsWith("/blog/tp-");

    // Scoped to the path it came from, so a stale report can't leak onto the next page (and so
    // article → text-post, which the route check alone can't catch, still corrects itself).
    const [focusReport, setFocusReport] = useState({ path: null, focused: null });
    const focusedReading = focusReport.path === location.pathname ? focusReport.focused : routeSaysArticle;
    const setFocusedReading = useCallback((focused) => {
        setFocusReport({ path: window.location.pathname, focused });
    }, []);

    // Check for new notifications
    useEffect(() => {
        if (access_token) {
            api.get("/new-notification")
                .then(({ data }) => {
                    setUserAuth(prev => ({ ...prev, ...data }));
                })
                .catch(() => {});
        }
    }, [access_token]);

    // YouTube-style mobile header & Desktop sticky composer scroll behavior
    useEffect(() => {
        const SCROLL_UP_THRESHOLD = 10;
        const TOP_BOUNCE_GUARD = 24;

        const clampScrollY = (rawY) => {
            const docMaxScroll = document.documentElement.scrollHeight - window.innerHeight;
            return docMaxScroll > 0
                ? Math.max(0, Math.min(rawY, docMaxScroll))
                : Math.max(0, rawY);
        };

        let lastScrollY = clampScrollY(window.scrollY);
        let headerOffset = 0;
        let ticking = false;
        let rafId = null;
        let scrollUpAccum = 0;
        let inTopBounce = false;

        const applyTransform = (offset) => {
            const isDesktop = window.innerWidth >= 1024;
            const transform = offset === 0 ? '' : `translateY(${-offset}px)`;

            if (isDesktop) {
                const topBar = document.querySelector('.mobile-top-bar');
                if (topBar) topBar.style.transform = '';
                const feedHeader = document.querySelector('.feed-sticky-header');
                if (feedHeader) feedHeader.style.transform = '';
            } else {
                const topBar = document.querySelector('.mobile-top-bar');
                const tabs = document.querySelector('.category-tabs');
                if (topBar) topBar.style.transform = transform;
                if (tabs) tabs.style.transform = transform;
                const feedHeader = document.querySelector('.feed-sticky-header');
                if (feedHeader) feedHeader.style.transform = '';
            }
        };

        const update = () => {
            const rawScrollY = window.scrollY;
            const currentScrollY = clampScrollY(rawScrollY);
            const delta = currentScrollY - lastScrollY;
            lastScrollY = currentScrollY;
            const isDesktop = window.innerWidth >= 1024;

            let maxOffset = 112;
            if (isDesktop) {
                const composer = document.querySelector('.composer-prompt');
                if (composer) {
                    const style = window.getComputedStyle(composer);
                    maxOffset = composer.offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
                } else {
                    maxOffset = 0;
                }
            }

            if (rawScrollY < 0) {
                inTopBounce = true;
            } else if (currentScrollY >= TOP_BOUNCE_GUARD) {
                inTopBounce = false;
            }

            if (currentScrollY <= 5 || (!isDesktop && inTopBounce)) {
                headerOffset = 0;
                scrollUpAccum = 0;
                applyTransform(0);
                document.body.classList.remove('scroll-down', 'scroll-up');
            } else if (delta > 0) {
                // Scrolling DOWN — always hide (even during momentum)
                scrollUpAccum = 0;
                if (maxOffset > 0) {
                    headerOffset = Math.min(headerOffset + delta, maxOffset);
                    applyTransform(headerOffset);
                    if (headerOffset >= maxOffset) {
                        document.body.classList.add('scroll-down');
                        document.body.classList.remove('scroll-up');
                    }
                }
            } else if (delta < 0) {
                // Scrolling UP
                if (maxOffset > 0) {
                    if (isDesktop) {
                        headerOffset = Math.max(headerOffset + delta, 0);
                        applyTransform(headerOffset);
                    } else {
                        const prevAccum = scrollUpAccum;
                        scrollUpAccum += Math.abs(delta);
                        if (scrollUpAccum >= SCROLL_UP_THRESHOLD) {
                            const revealDelta = prevAccum < SCROLL_UP_THRESHOLD
                                ? -(scrollUpAccum - SCROLL_UP_THRESHOLD)
                                : delta;
                            headerOffset = Math.max(headerOffset + revealDelta, 0);
                            applyTransform(headerOffset);
                        }
                    }

                    if (headerOffset <= 0) {
                        document.body.classList.remove('scroll-down');
                        document.body.classList.add('scroll-up');
                    }
                }
            }

            rafId = null;
            ticking = false;
        };

        const handleScroll = () => {
            if (!ticking) {
                ticking = true;
                rafId = requestAnimationFrame(update);
            }
        };

        let lastWidth = window.innerWidth;
        const handleResize = () => {
            lastScrollY = clampScrollY(window.scrollY);
            // Mobile browsers fire resize when their address bar hides/shows during scroll;
            // only reset on width changes so the bar doesn't pop back mid-scroll.
            if (window.innerWidth === lastWidth) return;
            lastWidth = window.innerWidth;
            headerOffset = 0;
            scrollUpAccum = 0;
            inTopBounce = false;
            applyTransform(0);
        };

        window.addEventListener('scroll', handleScroll, { passive: true });
        window.addEventListener('resize', handleResize);

        return () => {
            window.removeEventListener('scroll', handleScroll);
            window.removeEventListener('resize', handleResize);
            if (rafId !== null) cancelAnimationFrame(rafId);
            applyTransform(0);
        };
    }, []);

    const handleSearchKeyDown = (e) => {
        if (e.keyCode === 13 && searchQuery.length) {
            navigate(`/search/${encodeURIComponent(searchQuery)}`);
        }
    };

    const handleSearchClick = () => {
        if (searchQuery.length) {
            navigate(`/search/${encodeURIComponent(searchQuery)}`);
        }
    };

    const handleBlur = () => {
        setTimeout(() => {
            setUserNavPanel(false);
        }, 300);
    };

    return (
        <div className={"app-layout" + (focusedReading ? " app-layout--reading" : "")}>
            <a
                href="#main-content"
                className="skip-to-content"
                onClick={(event) => {
                    const main = document.getElementById("main-content");
                    if (!main) return;
                    event.preventDefault();
                    main.focus();
                }}
            >
                Skip to content
            </a>

            {/* Desktop left sidebar — hidden on mobile, and removed on the focused article read
                (the article's inline back button handles navigation there). */}
            {!focusedReading && <LeftSidebar />}

            {/* Mobile top bar — hidden on desktop, the reads page, and the focused article read. */}
            {location.pathname !== "/reads" && !focusedReading && <MobileTopBar />}

            {/* Main content area */}
            <main id="main-content" className="app-layout__main focus:outline-none" tabIndex={-1}>

                {/* Page content */}
                <div className={"app-layout__content" + (isDashboardOrSettings && location.pathname !== "/settings/profile" ? " app-layout__content--dashboard" : "")}>
                    <Outlet context={{ setFocusedReading }} />
                </div>
            </main>

            {/* Mobile bottom tab bar — hidden on desktop */}
            <BottomTabBar />
        </div>
    );
};

export default MainLayout;
