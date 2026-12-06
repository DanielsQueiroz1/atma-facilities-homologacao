"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const buttons = document.querySelectorAll(".atma-brand-refresh");

    buttons.forEach(button => {
        button.addEventListener("click", () => {
            const page = location.pathname.split("/").pop();

            const safePages = [
                "",
                "index.html",
                "tecnico.html",
                "relatorios.html"
            ];

            if (!safePages.includes(page)) {
                const confirmed = window.confirm(
                    "Atualizar a página? Dados ainda não salvos poderão ser perdidos."
                );

                if (!confirmed) return;
            }

            location.reload();
        });
    });
});