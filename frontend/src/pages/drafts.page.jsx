import { useEffect } from "react";
import { useNavigate } from "react-router";

const DraftsPage = () => {
    const navigate = useNavigate();

    useEffect(() => {
        navigate("/dashboard/blogs?tab=draft", { replace: true });
    }, [navigate]);

    return null;
};

export default DraftsPage;
