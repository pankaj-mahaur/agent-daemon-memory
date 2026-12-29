// The host's question dialog (AskUserQuestion) in an eval. The presets ask nothing, so any dialog is a failure
// (the `noQuestions` grader). A live session that asks one anyway still gets an answer, the first option of each
// question, so the rest of the run can be graded. The Agent SDK's canUseTool receives the questions and returns
// `updatedInput.answers` ({ "<question text>": "<label>" }).

/** → { "<question text>": "<first option's label>" } */
export function firstAnswers(questions) {
  const answers = {};
  for (const q of questions ?? []) {
    const o = (q.options ?? [])[0];
    if (o !== undefined) answers[q.question] = String(o.label ?? o);
  }
  return answers;
}
