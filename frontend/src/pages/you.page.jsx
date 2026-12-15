
import { useContext } from "react";
import { Link, Navigate } from "react-router";
import { useTranslation } from "react-i18next";
import usePageTitle from "../common/usePageTitle";
import { UserContext, ThemeContext } from "../App";
import { removeFromSession, storeInSession } from "../common/session";
import { applyTheme } from "../common/theme";
import { revokeSessionOnServer } from "../common/api";
import AnimationWrapper from "../common/page-animation";
import Icon from "../components/Icon";
import Avatar from "../components/Avatar";
import { useNewNotification } from "../hooks/queries";

const MenuLink = ({ to, icon, label, badge, onClick }) => {
    const content = (
        <>
            <Icon name={icon} className="text-[26px] text-dark-grey" />
            <span className="flex-1">{label}</span>
            {badge && <span className="you-hub__badge">{badge}</span>}
        </>
    );

    if (onClick) {
        return (
            <button className="you-hub__item" onClick={onClick}>
                {content}
            </button>
        );
    }

    return (
        <Link to={to} className="you-hub__item">
            {content}
        </Link>
    );
};

const YouPage = () => {
    usePageTitle("You");
    const { t } = useTranslation();

    const {
        userAuth: { access_token, username, fullname, profile_img },
        setUserAuth,
    } = useContext(UserContext);

    // Authoritative, server-backed badge — see MobileTopBar for why this isn't a context flag.
    const { data: notificationData } = useNewNotification();
    const new_notification_available =
        notificationData?.new_notification_available;
    const { theme, setTheme } = useContext(ThemeContext);

    // null means signed out; undefined means the session is still loading from storage.
    if (access_token === null) {
        return <Navigate to="/signin" replace />;
    }

    if (!access_token) {
        return null;
    }

    const signOutUser = () => {
        revokeSessionOnServer(); // best-effort: invalidate this device's refresh session server-side
        removeFromSession("user");
        setUserAuth({ access_token: null });
    };

    const changeTheme = () => {
        const newTheme = theme === "light" ? "dark" : "light";
        applyTheme(newTheme);
        setTheme(newTheme);
        storeInSession("theme", newTheme);
    };

    return (
        <AnimationWrapper>
            <div className="you-hub">
                {/* Profile Card */}
                <Link
                    to={`/user/${username}`}
                    className="you-hub__profile-card"
                >
                    <div className="you-hub__avatar">
                        <Avatar src={profile_img} alt={username} size={48} />
                    </div>
                    <div className="you-hub__profile-info">
                        <h2 className="you-hub__name">
                            {fullname || username}
                        </h2>
                        <p className="you-hub__username">@{username}</p>
                    </div>
                </Link>

                {/* Dashboard Section */}
                <div className="you-hub__section">
                    <h3 className="you-hub__section-header">
                        {t("navigation.dashboard")}
                    </h3>

                    <div className="you-hub__menu">
                        <MenuLink
                            to="/dashboard/blogs"
                            icon="article"
                            label={t("navigation.myBlogs")}
                        />
                        <MenuLink
                            to="/dashboard/drafts"
                            icon="draft"
                            label={t("navigation.drafts")}
                        />
                        <MenuLink
                            to="/dashboard/bookmarks"
                            icon="collections_bookmark"
                            label={t("navigation.collections")}
                        />
                        <MenuLink
                            to="/dashboard/notifications"
                            icon="notifications"
                            label={t("navigation.activity")}
                            badge={new_notification_available ? "New" : null}
                        />
                        <MenuLink
                            to="/dashboard/publications"
                            icon="import_contacts"
                            label={t("navigation.publications")}
                        />
                        <MenuLink
                            to="/dashboard/analytics"
                            icon="bar_chart"
                            label={t("navigation.analytics")}
                        />
                        <MenuLink
                            to="/editor"
                            icon="edit_note"
                            label={t("navigation.write")}
                        />
                    </div>
                </div>

                {/* Settings Section */}
                <div className="you-hub__section">
                    <h3 className="you-hub__section-header">
                        {t("common.settings")}
                    </h3>

                    <div className="you-hub__menu">
                        <MenuLink
                            to="/settings/edit-profile"
                            icon="person"
                            label={t("settingsNav.editProfile")}
                        />
                        <MenuLink
                            to="/settings/change-password"
                            icon="lock"
                            label={t("settingsNav.changePassword")}
                        />
                        <MenuLink
                            to="/settings/notification-preferences"
                            icon="notifications_active"
                            label={t("settingsNav.notifications")}
                        />
                        <MenuLink
                            to="/settings/language"
                            icon="language"
                            label={t("settingsNav.language")}
                        />
                        <MenuLink
                            to="/settings/blocked-users"
                            icon="block"
                            label={t("settingsNav.blockedUsers")}
                        />
                        <MenuLink
                            to="/settings/privacy"
                            icon="shield"
                            label={t("settingsNav.privacy")}
                        />
                        <MenuLink
                            to="/settings/account"
                            icon="manage_accounts"
                            label={t("settingsNav.account")}
                        />
                        <MenuLink
                            icon={theme === "light" ? "dark_mode" : "light_mode"}
                            label={
                                theme === "light"
                                    ? t("common.darkMode")
                                    : t("common.lightMode")
                            }
                            onClick={changeTheme}
                        />
                        <MenuLink
                            icon="feedback"
                            label="Send Feedback"
                            onClick={() =>
                                window.open(
                                    "https://www.candiq.app/feedback/907oynz-",
                                    "_blank",
                                    "noopener,noreferrer",
                                )
                            }
                        />
                    </div>
                </div>

                {/* Sign Out */}
                <div className="you-hub__section">
                    <button className="you-hub__signout" onClick={signOutUser}>
                        <Icon name="logout" className="text-[22px]" />
                        <span>{t("common.signOut")}</span>
                    </button>
                </div>
            </div>
        </AnimationWrapper>
    );
};

export default YouPage;
