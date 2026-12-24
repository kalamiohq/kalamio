import { Route, Routes } from "react-router";
import MainLayout from "./components/main-layout.component";
import ScrollToTop from "./components/scroll-to-top.component";
import { createContext, useEffect, useState, lazy, Suspense } from "react";
import { reloadOnce, clearChunkReloadFlag } from "./common/chunk-reload";
import { useQueryClient } from '@tanstack/react-query';
import { lookInSession } from "./common/session";
import { applyTheme, getSavedTheme, getSystemTheme, resolveTheme, saveTheme, subscribeToSystemTheme } from "./common/theme";
import { disconnectSocket } from "./common/socket";
import { Toaster } from 'react-hot-toast';
import Loader from "./components/loader.component";
import CustomTooltip from "./components/CustomTooltip";



// Lazy load all pages — only downloaded when the user navigates to them
const lazyWithReload = (importer) =>
    lazy(() =>
        importer()
            .then((module) => {
                clearChunkReloadFlag();
                return module;
            })
            .catch((error) => {
                reloadOnce();
                throw error;
            })
    );

const UserAuthForm =lazyWithReload(() => import("./pages/userAuthForm.page"));
const LandingPage =lazyWithReload(() => import("./pages/landing.page"));
const Editor =lazyWithReload(() => import("./pages/editor.pages"));
const HomePage = lazyWithReload(() => import("./pages/home.page"));
const ReadsPage = lazyWithReload(() => import("./pages/reads.page"));
const SearchPage = lazyWithReload(() => import("./pages/search.page"));
const PageNotFound = lazyWithReload(() => import("./pages/404.page"));
const ProfilePage = lazyWithReload(() => import("./pages/profile.page"));
const BlogPage = lazyWithReload(() => import("./pages/blog.page"));
const ChangePassword = lazyWithReload(() => import("./pages/change-password.page"));
const EditProfile = lazyWithReload(() => import("./pages/edit-profile.page"));
const Notifications = lazyWithReload(() => import("./pages/notifications.page"));
const ManageBlogs = lazyWithReload(() => import("./pages/manage-blogs.page"));

const PublicationPage = lazyWithReload(() => import("./pages/publication.page"));
const CreatePublicationPage = lazyWithReload(() => import("./pages/create-publication.page"));
const EditPublicationPage = lazyWithReload(() => import("./pages/edit-publication.page"));
const ManagePublicationsPage = lazyWithReload(() => import("./pages/manage-publications.page"));
const BookmarksPage = lazyWithReload(() => import("./pages/bookmarks.page"));
const DraftsPage = lazyWithReload(() => import("./pages/drafts.page"));
const YouPage = lazyWithReload(() => import("./pages/you.page"));
const NotificationPreferences = lazyWithReload(() => import("./pages/notification-preferences.page"));
const AnalyticsPage = lazyWithReload(() => import("./pages/analytics.page"));
const BlockedUsersPage = lazyWithReload(() => import("./pages/blocked-users.page"));
const AccountManagementPage = lazyWithReload(() => import("./pages/account-management.page"));
const PrivacySettingsPage = lazyWithReload(() => import("./pages/privacy-settings.page"));
const LanguageSettingsPage = lazyWithReload(() => import("./pages/language-settings.page"));
const MessagesPage = lazyWithReload(() => import("./pages/messages.page"));
const AuthCallback = lazyWithReload(() => import("./pages/auth-callback.page"));
const VerifyOtp = lazyWithReload(() => import("./pages/verify-otp.page"));
const ForgotPassword = lazyWithReload(() => import("./pages/forgot-password.page"));
const ResetPassword = lazyWithReload(() => import("./pages/reset-password.page"));
const SubscriptionsPage = lazyWithReload(() => import("./pages/subscriptions.page"));
const CommentThreadPage = lazyWithReload(() => import("./pages/comment-thread.page"));
const CollectionPage = lazyWithReload(() => import("./pages/collection.page"));
export const UserContext = createContext({});
export const ThemeContext = createContext({});

const App = () => {

    const queryClient = useQueryClient();
    const [userAuth, setUserAuth] = useState({});
    const [theme, setThemeState] = useState(() => getSavedTheme());
    const [systemTheme, setSystemTheme] = useState(() => getSystemTheme());
    const resolvedTheme = theme === "system" ? systemTheme : resolveTheme(theme);

    const setTheme = (nextTheme) => {
        const updateTheme = () => {
            const mode = saveTheme(nextTheme);
            if (mode === "system") {
                setSystemTheme(getSystemTheme());
            }
            setThemeState(mode);
        };
        const prefersReducedMotion =
            typeof window.matchMedia === "function" &&
            window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        if (
            typeof document.startViewTransition === "function" &&
            !prefersReducedMotion
        ) {
            document.startViewTransition(updateTheme);
        } else {
            updateTheme();
        }
    };

    useEffect(() => {

        let userInSession = lookInSession("user");
        if (userInSession) {
            const parsed = JSON.parse(userInSession);
            // Extract _id from JWT if not stored in session (backward compat)
            if (!parsed._id && parsed.access_token) {
                try {
                    const payload = JSON.parse(atob(parsed.access_token.split('.')[1]));
                    parsed._id = payload.id;
                } catch {}
            }
            setUserAuth(parsed);
        } else {
            setUserAuth({ access_token: null });
        }

        // Restore saved theme (system = default, follows prefers-color-scheme)
        document.documentElement.classList.add("no-transition");
        applyTheme(getSavedTheme());

        // Re-enable transitions after first paint
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                document.documentElement.classList.remove("no-transition");
            });
        });

        // Dismiss splash screen after a minimum display time
        const splash = document.getElementById("splash");
        if (splash) {
            const timer = setTimeout(() => {
                splash.classList.add("splash-hide");
                splash.addEventListener("transitionend", () => splash.remove(), { once: true });
            }, 1500);
            return () => clearTimeout(timer);
        }

    }, [])

    // Cross-tab auth sync. The `storage` event fires only in OTHER tabs, so when one tab logs in/out or
    // rotates its refresh token (both rewrite the "user" key), every other open tab mirrors it here — a
    // logout in one tab logs the rest out, and no tab lingers with a rotated-out token in memory.
    // (Per-request auth already reads the freshest token straight from localStorage; this keeps the
    // in-memory userAuth — and the logout side-effects below — consistent across tabs.)
    useEffect(() => {
        const onStorage = (e) => {
            if (e.key !== "user" || (e.storageArea && e.storageArea !== localStorage)) return;
            if (e.newValue == null) {
                setUserAuth({ access_token: null });
                return;
            }
            try {
                const parsed = JSON.parse(e.newValue);
                if (!parsed._id && parsed.access_token) {
                    try { parsed._id = JSON.parse(atob(parsed.access_token.split('.')[1])).id; } catch {}
                }
                setUserAuth(parsed);
            } catch { /* ignore a malformed cross-tab write */ }
        };
        window.addEventListener("storage", onStorage);
        return () => window.removeEventListener("storage", onStorage);
    }, []);

    // Clear all cached query data when user logs out
    useEffect(() => {
        if (userAuth.access_token === null) {
            queryClient.clear();
        }
    }, [userAuth.access_token, queryClient]);

    // Screens open the socket when they need it (see common/socket.js); logging out closes it.
    useEffect(() => {
        if (!userAuth.access_token) {
            disconnectSocket();
        }
    }, [userAuth.access_token]);

    useEffect(() => {
        const resolved = applyTheme(theme);
        if (theme !== "system") return;
        setSystemTheme(resolved);
        return subscribeToSystemTheme((nextSystemTheme) => {
            setSystemTheme(nextSystemTheme);
            applyTheme("system");
        });
    }, [theme]);

    return (
        <ThemeContext.Provider value={{ theme, resolvedTheme, setTheme }}>
            <UserContext.Provider value={{userAuth, setUserAuth}}>
                <Toaster
                    position="top-center"
                    toastOptions={{
                        duration: 3000,
                        style: {
                            background: resolvedTheme === 'dark' ? '#2d2d2c' : '#fff',
                            color: resolvedTheme === 'dark' ? '#f5f5f5' : '#0f0f0f',
                            border: `1px solid ${resolvedTheme === 'dark' ? '#373735' : '#e6e6e6'}`,
                            borderRadius: '12px',
                            fontSize: '14px',
                            fontFamily: "'DM Sans', sans-serif",
                            boxShadow: resolvedTheme === 'dark'
                                ? '0 10px 20px rgba(0,0,0,0.4)'
                                : '0 10px 20px rgba(0,0,0,0.08)',
                        },
                    }}
                />
                <CustomTooltip />
                <ScrollToTop />
                <Suspense fallback={<Loader />}>
                    <Routes>
                        <Route path="/editor" element={<Editor/>} />
                        <Route path="/editor/:blog_id" element={<Editor/>} />
                        <Route path="/welcome" element={<LandingPage />} />
                        <Route path="/" element={<MainLayout />} >
                            <Route index element={<HomePage />} />
                        <Route path="reads" element={<ReadsPage />} />
                            <Route path="dashboard/blogs" element={<ManageBlogs />} />
                            <Route path="dashboard/notifications" element={<Notifications />} />

                            <Route path="dashboard/publications" element={<ManagePublicationsPage />} />
                            <Route path="dashboard/create-publication" element={<CreatePublicationPage />} />
                            <Route path="dashboard/edit-publication/:slug" element={<EditPublicationPage />} />
                            <Route path="dashboard/bookmarks" element={<BookmarksPage />} />
                            <Route path="collections" element={<BookmarksPage />} />
                            <Route path="dashboard/drafts" element={<DraftsPage />} />
                            <Route path="settings/profile" element={<ProfilePage />} />
                            <Route path="settings/edit-profile" element={<EditProfile />} />
                            <Route path="settings/change-password" element={<ChangePassword />} />
                            <Route path="settings/notification-preferences" element={<NotificationPreferences />} />
                            <Route path="settings/blocked-users" element={<BlockedUsersPage />} />
                            <Route path="dashboard/analytics" element={<AnalyticsPage />} />
                            <Route path="settings/privacy" element={<PrivacySettingsPage />} />
                            <Route path="settings/language" element={<LanguageSettingsPage />} />
                            <Route path="settings/account" element={<AccountManagementPage />} />
                            <Route path="you" element={<YouPage />} />
                            <Route path="signin" element={<UserAuthForm type="sign-in"/>} />
                            <Route path="signup" element={<UserAuthForm type="sign-up" />} />
                            <Route path="verify-otp" element={<VerifyOtp />} />
                            <Route path="forgot-password" element={<ForgotPassword />} />
                            <Route path="reset-password" element={<ResetPassword />} />
                            <Route path="search/:query" element={<SearchPage />} />
                            <Route path="user/:id" element={<ProfilePage />} />
                            <Route path="publication/:slug" element={<PublicationPage />} />
                            <Route path="subscriptions" element={<SubscriptionsPage />} />
                            <Route path="messages" element={<MessagesPage />} />
                            <Route path="blog/:blog_id" element={<BlogPage />} />
                            <Route path="comment/:comment_id" element={<CommentThreadPage />} />
                            <Route path="collection/:collectionId" element={<CollectionPage />} />
                            <Route path="auth/callback" element={<AuthCallback />} />
                            <Route path="*" element={<PageNotFound />} />
                        </Route>

                    </Routes>
                </Suspense>

            </UserContext.Provider>
        </ThemeContext.Provider>
    )
}

export default App;
