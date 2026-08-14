// Extraction
export const extractJobFromPage = () => {
  const url = window.location.href;
  const title = document.querySelector("h1")?.innerText || "Unknown";
  const company = document.querySelector(".company")?.innerText || "Unknown";
  const location = document.querySelector(".location")?.innerText || "Unknown";
  const salary = document.querySelector(".salary")?.innerText || "Unknown";

  return {
    url,
    title,
    company,
    location,
    salary,
  };
};
