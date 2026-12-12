
import { useTranslation } from "react-i18next";
import usePageTitle from "../common/usePageTitle";
import AnimationWrapper from "../common/page-animation";

const LanguageSettingsPage = () => {
    const { t, i18n } = useTranslation();

    usePageTitle(t("settings.language.pageTitle"));

    const handleLanguageChange = (e) => {
        i18n.changeLanguage(e.target.value);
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
                        value={i18n.resolvedLanguage || i18n.language}
                        onChange={handleLanguageChange}
                        className="w-full p-3 rounded-lg border border-grey"
                        aria-label={t("settings.language.label")}
                    >
                        <option value="en">
                            {t("settings.language.english")}
                        </option>
                        <option value="hi">
                            {t("settings.language.hindi")}
                        </option>
                    </select>
                </div>
            </div>
        </AnimationWrapper>
    );
};

export default LanguageSettingsPage;
