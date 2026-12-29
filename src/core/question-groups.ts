// Sorting searches that are questions by the word they start with.

const FORMS: Record<string, string[]> = {
  How: ["how"],
  What: ["what", "whats"],
  Why: ["why"],
  When: ["when"],
  Where: ["where"],
  Which: ["which"],
  Who: ["who"],
  Can: ["can", "could"],
  Is: ["is", "are"],
  Does: ["does", "do", "did"],
  Should: ["should", "will"],
};

export interface QuestionGroup {
  word: string;
  questions: string[];
}

/** Leaves out searches that aren't questions, repeats, and groups with nothing in them. */
export function groupQuestions(searches: string[]): QuestionGroup[] {
  const unique = [...new Set(searches.map((s) => s.trim().toLowerCase()))].filter((s) => s.includes(" "));
  return Object.entries(FORMS).flatMap(([word, forms]) => {
    const questions = unique.filter((s) => forms.includes(s.split(" ")[0].replace(/['’]/g, "")));
    return questions.length ? [{ word, questions }] : [];
  });
}
