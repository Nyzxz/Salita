import type { QuizAttemptRecord } from '@shared/types';

/** Question-by-question review of a finished attempt: what was chosen and what was correct. */
export function QuizReview({ attempt }: { attempt: QuizAttemptRecord }) {
  if (!attempt.review?.length) return null;
  return (
    <section aria-label={`Review of ${attempt.quizTitle}`} className="min-w-0 max-w-full text-left">
      <h4 className="text-base font-semibold text-parchment">Review your answers</h4>
      <ol className="mt-4 flex flex-col gap-5">
        {attempt.review.map((item, index) => {
          const isCorrect = item.userAnswer === item.correctAnswerIndex;
          return (
            <li key={`${index}-${item.questionText}`} className="min-w-0 rounded-xl border border-night-border bg-night-deep/40 p-4">
              <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                <span className={`mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-md text-xs font-bold ${isCorrect ? 'bg-leaf/15 text-leaf' : 'bg-clay/15 text-clay'}`}>
                  {index + 1}
                </span>
                <p className="min-w-0 flex-1 basis-48 break-words font-medium text-parchment">{item.questionText}</p>
                <span className={`${isCorrect ? 'badge-leaf' : 'badge-clay'} flex-none`}>{item.earned}/{item.points} pts</span>
              </div>
              <ul className="mt-3 flex flex-col gap-2">
                {item.options.map((option, optionIndex) => {
                  const isAnswer = optionIndex === item.correctAnswerIndex;
                  const isChosen = optionIndex === item.userAnswer;
                  return (
                    <li
                      key={`${optionIndex}-${option}`}
                      className={`flex flex-wrap items-start justify-between gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-xs sm:text-sm ${
                        isAnswer ? 'border-leaf/50 bg-leaf/10 text-parchment' : isChosen ? 'border-clay/50 bg-clay/10 text-parchment' : 'border-night-border text-muted'
                      }`}
                    >
                      <span className="min-w-0 flex-1 basis-32 break-words">{option}</span>
                      <span className="max-w-full text-xs">
                        {isAnswer && <span className="text-leaf">{isChosen ? 'Correct answer · your answer' : 'Correct answer'}</span>}
                        {isChosen && !isAnswer && <span className="text-clay">Your answer</span>}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {item.explanation && (
                <p className="mt-3 rounded-xl border border-gold/20 bg-gold/5 px-3 py-2 text-sm leading-relaxed text-parchment/90">
                  <span className="eyebrow mr-2">Why</span>{item.explanation}
                </p>
              )}
              {item.userAnswer < 0 && <p className="mt-2 text-xs text-clay">You left this blank.</p>}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
