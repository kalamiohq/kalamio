import { useState } from "react";
import { useTranslation } from "react-i18next";
import usePageTitle from "../common/usePageTitle";
import AnimationWrapper from "../common/page-animation";

const LanguageSettingsPage = () => {
    const { t, i18n } = useTranslation();
    const [languageLoadError, setLanguageLoadError] = useState(false);
    const [isRetrying, setIsRetrying] = useState(false);

    usePageTitle(t("settings.language.pageTitle"));

    const handleLanguageChange = async (e) => {
        const selectedLanguage = e.target.value;

        setLanguageLoadError(false);

        try {
            await i18n.changeLanguage(selectedLanguage);

            if (selectedLanguage === "hi" && i18n.resolvedLanguage !== "hi") {
                setLanguageLoadError(true);
            }
        } catch (error) {
            console.error("Language change failed:", error);

            if (selectedLanguage === "hi") {
                setLanguageLoadError(true);
            }
        }
    };

    const handleRetry = async () => {
        setIsRetrying(true);

        try {
            const reloadError = await new Promise((resolve) => {
                i18n.reloadResources(["hi"], ["translation"], (error) => {
                    resolve(error);
                });
            });

            if (reloadError || !i18n.hasResourceBundle("hi", "translation")) {
                throw new Error("Hindi translations could not be reloaded");
            }

            await i18n.changeLanguage("hi");

            if (i18n.resolvedLanguage !== "hi") {
                throw new Error("Hindi could not be activated");
            }

            setLanguageLoadError(false);
        } catch (error) {
            console.error("Failed to reload Hindi translations:", error);
            setLanguageLoadError(true);
        } finally {
            setIsRetrying(false);
        }
    };

    return (
        <AnimationWrapper>
            <div>
                <h1 className="max-md:hidden">
                    {t("settings.language.pageTitle")}
                </h1>

                <p className="text-dark-grey text-sm mt-2 mb-8 max-md:mt-2">
                    {t("settings.language.description")}
                </p>

                <div className="privacy__section">
                    <div className="privacy__section-header">
                        <h2>{t("settings.language.label")}</h2>
                    </div>

                    <select
                        value={i18n.resolvedLanguage || "en"}
                        onChange={handleLanguageChange}
                        className="w-full p-3 rounded-lg border border-grey"
                        aria-label={t("settings.language.label")}
                    >
                        <option value="en">English</option>
                        <option value="hi">हिन्दी</option>
                    </select>

                    {languageLoadError && (
                        <div role="alert" className="mt-4 text-sm text-red-600">
                            <p>
                                Hindi translations could not be loaded. English
                                is still available.
                            </p>

                            <button
                                type="button"
                                onClick={handleRetry}
                                disabled={isRetrying}
                                className="mt-2 underline font-medium disabled:opacity-50"
                            >
                                {isRetrying ? "Retrying..." : "Retry Hindi"}
                            </button>
                        </div>
                    )}
                </div>
            </div>
        </AnimationWrapper>
    );
};

export default LanguageSettingsPage;
