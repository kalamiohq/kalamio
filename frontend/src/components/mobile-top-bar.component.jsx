import { useContext, useState, useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router";
import { UserContext } from "../App";
import Icon from "./Icon";
import Logo from "./Logo";
import { useNewNotification } from "../hooks/queries";
import { useTranslation } from "react-i18next";

const MobileTopBar = () => {

    const { t } = useTranslation();

    const { userAuth: { access_token } } = useContext(UserContext);
    // Read the badge from the query, not a context flag: the query is the authoritative value
    // (server-backed, socket-invalidated, 60s poll), so it also CLEARS when a notification is
    // removed — e.g. someone revoking a like.
    const { data: notificationData } = useNewNotification();
    const new_notification_available = notificationData?.new_notification_available;
    const [searchOpen, setSearchOpen] = useState(false);
    const [searchQuery, setSearchQuery] = useState("");
    const navigate = useNavigate();
    const location = useLocation();

    // Check if we are inside a section of the "You" hub (dashboard or settings)
    const isSubPage = location.pathname.startsWith("/dashboard") || location.pathname.startsWith("/settings");

    // Get the title for the current sub-page
    const getPageTitle = () => {
        const path = location.pathname;

        if (path.includes("/dashboard/blogs")) return t("navigation.myBlogs");
        if (path.includes("/dashboard/drafts")) return t("navigation.drafts");
        if (path.includes("/dashboard/bookmarks")) return t("navigation.collections");
        if (path.includes("/dashboard/notifications")) return t("navigation.activity");
        if (path.includes("/dashboard/publications")) return t("navigation.publications");
        if (path.includes("/dashboard/analytics")) return t("navigation.analytics");
        if (path.includes("/settings/language")) return t("settings.language.pageTitle");
        if (path.includes("/settings/profile")) return t("settingsNav.profile");
        if (path.includes("/settings/edit-profile")) return t("settingsNav.editProfile");
        if (path.includes("/settings/change-password")) return t("settingsNav.changePassword");
        if (path.includes("/settings/notification-preferences")) return t("settingsNav.notifications");
        if (path.includes("/settings/blocked-users")) return t("settingsNav.blockedUsers");
        if (path.includes("/settings/privacy")) return t("settingsNav.privacy");
        if (path.includes("/settings/account")) return t("settingsNav.account");

        return t("navigation.back");
    };

    // Listen for search-open event from bottom tab bar
    useEffect(() => {
        const handler = () => setSearchOpen(true);
        window.addEventListener("open-mobile-search", handler);
        return () => window.removeEventListener("open-mobile-search", handler);
    }, []);
    // Close search when navigating to another page: this bar stays
    // mounted across routes, so search state would otherwise survive
    useEffect(() => {
        setSearchOpen(false);
        setSearchQuery("");
    }, [location.pathname]);

    const handleSearchKeyDown = (e) => {
        if (e.keyCode === 13 && searchQuery.length) {
            // Encode: raw queries containing /, #, ? or % break the :query route param
            navigate(`/search/${encodeURIComponent(searchQuery)}`);
            setSearchOpen(false);
            setSearchQuery("");
        }
    };

    const handleSearchClick = () => {
        if (searchQuery.length) {
            navigate(`/search/${encodeURIComponent(searchQuery)}`);
            setSearchOpen(false);
            setSearchQuery("");
        }
    };

    return (
        <header className="mobile-top-bar">
            {searchOpen ? (
                <div className="mobile-top-bar__search">
                    <Icon name="search" className="text-xl text-dark-grey" />
                    <input
                        type="text"
                        placeholder={t("common.search")}
                        className="mobile-top-bar__search-input"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        onKeyDown={handleSearchKeyDown}
                        autoFocus
                    />
                    {searchQuery.length > 0 && (
                        <div className="flex items-center gap-1">
                            <button onClick={() => setSearchQuery("")} className="text-dark-grey hover:text-black flex items-center justify-center p-1 transition-colors" aria-label={t("common.clearSearch")}>
                                <Icon name="close" className="text-lg" />
                            </button>
                            <div className="w-[1px] h-5 bg-border mx-1"></div>
                            <button onClick={handleSearchClick} className="text-black hover:opacity-80 flex items-center justify-center p-1 transition-colors" aria-label={t("common.search")}>
                                <Icon name="search" className="text-lg" />
                            </button>
                        </div>
                    )}
                    {!searchQuery.length && (
                        <button onClick={() => setSearchOpen(false)} className="p-1 text-dark-grey hover:text-black" aria-label={t("common.closeSearch")}>
                            <Icon name="close" className="text-xl" />
                        </button>
                    )}
                </div>
            ) : (
                <>
                    {/* Left: Logo + Brand name OR Back button */}
                    {isSubPage ? (
                        <button onClick={() => navigate(-1)} className="flex items-center gap-1 -ml-1 py-1 pr-3 rounded-full hover:bg-grey transition-colors text-black">
                            <Icon name="arrow_back" className="text-[22px]" />
                            <span className="font-semibold text-[15px]">{getPageTitle()}</span>
                        </button>
                    ) : (
                        <Link to="/" state={{ resetScroll: true }} className="mobile-top-bar__brand flex items-center">
                            <Logo />
                        </Link>
                    )}

                    {/* Right: Notifications or Sign in + Search (Hidden on sub-pages) */}
                    {!isSubPage && (
                        <div className="mobile-top-bar__actions">
                            {access_token ? (
                                <Link
                                    to="/dashboard/notifications"
                                    className="mobile-top-bar__icon-btn relative"
                                    aria-label={t("settingsNav.notifications")}
                                >
                                    <Icon name="notifications" className="text-2xl" />
                                    {new_notification_available && (
                                        <span className="notification-badge !w-2 !h-2"></span>
                                    )}
                                </Link>
                            ) : (
                                <Link
                                    to="/signin"
                                    className="btn-dark !py-1.5 !px-3.5 !text-base mr-1"
                                >
                                    {t("common.signIn")}
                                </Link>
                            )}
                            <button
                                className="mobile-top-bar__icon-btn"
                                onClick={() => setSearchOpen(true)}
                                aria-label={t("common.openSearch")}
                            >
                                <Icon name="search" className="text-2xl" />
                            </button>
                        </div>
                    )}
                </>
            )}
        </header>
    );
};

export default MobileTopBar;
