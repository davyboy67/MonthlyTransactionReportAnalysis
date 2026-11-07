import { passwordProblems } from "@transaction-report/shared";

export function passwordError(password: string): string | null {
  const problems = passwordProblems(password);
  return problems.length > 0 ? `Password needs: ${problems.join(", ")}` : null;
}
