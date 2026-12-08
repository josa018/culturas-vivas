import { ScreenId, NavigationAction } from "../navigation/index";
import type { SurveyAnswers } from "../navigation/types";
import type { ScreenView, NavigationDispatcher } from "./base-screen";
import {
  UI_CLASSES,
  UI_TEXT,
  CULTURAL_ASSETS,
  formatSurveyRatingAriaLabel,
} from "./constants";
import { SURVEY_CONSTANTS } from "../survey/constants";
import { SurveySubmissionService } from "../survey/survey-submission-service";

export interface SurveyTimerAdapter {
  schedule(callback: () => void, delayMs: number): ReturnType<typeof setTimeout>;
  cancel(timerId: ReturnType<typeof setTimeout>): void;
}

const DEFAULT_SURVEY_TIMER: SurveyTimerAdapter = {
  schedule: (callback, delayMs) => setTimeout(callback, delayMs),
  cancel: (timerId) => clearTimeout(timerId),
};

export class SurveyScreenView implements ScreenView {
  public readonly id = ScreenId.SURVEY;
  private container: HTMLElement | null = null;
  private formBodyEl: HTMLElement | null = null;
  private thankYouEl: HTMLElement | null = null;
  private submitBtn: HTMLButtonElement | null = null;
  private feedbackTextarea: HTMLTextAreaElement | null = null;
  private ratingLabelEl: HTMLElement | null = null;
  private starButtons: HTMLButtonElement[] = [];
  private readonly dispatch: NavigationDispatcher;
  private readonly submissionService: SurveySubmissionService;
  private readonly timer: SurveyTimerAdapter;
  private selectedRating: number = SURVEY_CONSTANTS.RATING.DEFAULT;
  private isSubmitting = false;
  private pendingCompletionAnswers: SurveyAnswers | null = null;
  private hasDispatchedCompletion = false;
  private autoReturnTimerId: ReturnType<typeof setTimeout> | null = null;

  constructor(
    dispatch: NavigationDispatcher,
    submissionService: SurveySubmissionService = new SurveySubmissionService(),
    timer: SurveyTimerAdapter = DEFAULT_SURVEY_TIMER,
  ) {
    this.dispatch = dispatch;
    this.submissionService = submissionService;
    this.timer = timer;
  }

  public mount(parent: HTMLElement): void {
    if (this.container) {
      return;
    }

    const element = document.createElement("section");
    element.className = `${UI_CLASSES.SCREEN_CONTAINER} cv-screen--survey`;
    element.setAttribute("data-screen-id", this.id);

    const card = document.createElement("div");
    card.className = `${UI_CLASSES.NIERIKA_CARD} cv-survey-card`;

    const formBody = document.createElement("div");
    formBody.className = UI_CLASSES.SURVEY_FORM_BODY;
    this.formBodyEl = formBody;

    const title = document.createElement("h2");
    title.className = "cv-title";
    title.textContent = UI_TEXT.SURVEY_TITLE;

    const ratingQuestion = document.createElement("div");
    ratingQuestion.className = "cv-survey-question";

    const ratingLabel = document.createElement("label");
    ratingLabel.className = "cv-label";
    ratingLabel.textContent = UI_TEXT.SURVEY_QUESTION_RATING;

    const ratingGroup = document.createElement("div");
    ratingGroup.className = UI_CLASSES.RATING_GROUP;
    ratingGroup.setAttribute("role", "radiogroup");
    ratingGroup.setAttribute("aria-label", UI_TEXT.SURVEY_QUESTION_RATING);

    this.starButtons = [];
    for (
      let star = SURVEY_CONSTANTS.RATING.MIN;
      star <= SURVEY_CONSTANTS.RATING.MAX;
      star++
    ) {
      const starBtn = document.createElement("button");
      starBtn.type = "button";
      starBtn.className = UI_CLASSES.RATING_BUTTON;
      starBtn.setAttribute("role", "radio");
      starBtn.setAttribute("data-rating", star.toString());
      starBtn.setAttribute(
        "aria-label",
        formatSurveyRatingAriaLabel(star, SURVEY_CONSTANTS.RATING.MAX),
      );

      const flowerIcon = document.createElement("img");
      flowerIcon.src = CULTURAL_ASSETS.HIKURI_FLOWER_ICON;
      flowerIcon.alt = UI_TEXT.SURVEY_ICON_ALT_FLOWER;
      flowerIcon.className = "cv-rating-flower-img";
      starBtn.appendChild(flowerIcon);

      starBtn.addEventListener("click", (event) => {
        event.stopPropagation();
        this.selectedRating = star;
        this.syncRatingVisuals();
      });

      this.starButtons.push(starBtn);
      ratingGroup.appendChild(starBtn);
    }

    const verbalLabel = document.createElement("p");
    verbalLabel.className = UI_CLASSES.SURVEY_RATING_LABEL;
    verbalLabel.setAttribute("data-survey-rating-label", "true");
    verbalLabel.setAttribute("aria-live", "polite");
    this.ratingLabelEl = verbalLabel;

    ratingQuestion.append(ratingLabel, ratingGroup, verbalLabel);

    const feedbackQuestion = document.createElement("div");
    feedbackQuestion.className = "cv-survey-question";

    const feedbackLabel = document.createElement("label");
    feedbackLabel.className = "cv-label";
    feedbackLabel.setAttribute("for", "cv-feedback-input");
    feedbackLabel.textContent = UI_TEXT.SURVEY_QUESTION_FEEDBACK;

    const feedbackTextarea = document.createElement("textarea");
    feedbackTextarea.id = "cv-feedback-input";
    feedbackTextarea.className = "cv-textarea";
    feedbackTextarea.rows = SURVEY_CONSTANTS.FEEDBACK.TEXTAREA_ROWS;
    feedbackTextarea.maxLength = SURVEY_CONSTANTS.FEEDBACK.MAX_LENGTH;
    feedbackTextarea.placeholder = UI_TEXT.SURVEY_FEEDBACK_PLACEHOLDER;
    this.feedbackTextarea = feedbackTextarea;

    feedbackQuestion.append(feedbackLabel, feedbackTextarea);

    const buttonStack = document.createElement("div");
    buttonStack.className = "cv-button-stack";

    const submitBtn = document.createElement("button");
    submitBtn.type = "button";
    submitBtn.className = UI_CLASSES.BUTTON_PRIMARY;
    submitBtn.setAttribute("data-action", "submit-survey");

    const submitLabel = document.createElement("span");
    submitLabel.textContent = UI_TEXT.SURVEY_BTN_SUBMIT;
    submitBtn.appendChild(submitLabel);

    submitBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      if (this.isSubmitting || this.pendingCompletionAnswers !== null) {
        return;
      }
      this.isSubmitting = true;
      submitBtn.disabled = true;

      const feedbackValue = feedbackTextarea.value
        ? feedbackTextarea.value.trim()
        : "";
      const answers: SurveyAnswers = {
        rating: this.selectedRating,
        feedback: feedbackValue || undefined,
      };

      void this.submissionService
        .submit({
          rating: answers.rating,
          feedback: answers.feedback,
        })
        .catch(() => undefined)
        .finally(() => {
          this.isSubmitting = false;
          submitBtn.disabled = false;
        });

      this.enterThankYouState(answers);
    });

    const skipBtn = document.createElement("button");
    skipBtn.type = "button";
    skipBtn.className = UI_CLASSES.BUTTON_OUTLINE;
    skipBtn.setAttribute("data-action", "skip-survey");

    const skipLabel = document.createElement("span");
    skipLabel.textContent = UI_TEXT.SURVEY_BTN_SKIP;
    skipBtn.appendChild(skipLabel);

    skipBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      this.clearAutoReturnTimer();
      this.dispatch(NavigationAction.SKIP_SURVEY);
    });

    buttonStack.append(submitBtn, skipBtn);
    formBody.append(title, ratingQuestion, feedbackQuestion, buttonStack);

    // Phase 2: Warm post-submission Thank-You state
    const thankYou = document.createElement("div");
    thankYou.className = UI_CLASSES.SURVEY_THANK_YOU;
    thankYou.setAttribute("data-survey-thank-you", "true");
    thankYou.setAttribute("role", "status");
    thankYou.setAttribute("aria-live", "polite");
    thankYou.hidden = true;

    const thankYouIcon = document.createElement("img");
    thankYouIcon.className = UI_CLASSES.SURVEY_THANK_YOU_ICON;
    thankYouIcon.src = CULTURAL_ASSETS.HIKURI_FLOWER_ICON;
    thankYouIcon.alt = "";
    thankYouIcon.setAttribute("aria-hidden", "true");

    const thankYouTitle = document.createElement("h2");
    thankYouTitle.className = "cv-title";
    thankYouTitle.textContent = UI_TEXT.SURVEY_THANK_YOU_TITLE;

    const thankYouBody = document.createElement("p");
    thankYouBody.className = "cv-description";
    thankYouBody.textContent = UI_TEXT.SURVEY_THANK_YOU_BODY;

    const finishBtn = document.createElement("button");
    finishBtn.type = "button";
    finishBtn.className = UI_CLASSES.BUTTON_PRIMARY;
    finishBtn.setAttribute("data-action", "survey-finish");
    finishBtn.textContent = UI_TEXT.SURVEY_THANK_YOU_BTN;
    finishBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      this.completeSurveyOnce();
    });

    thankYou.append(thankYouIcon, thankYouTitle, thankYouBody, finishBtn);
    this.thankYouEl = thankYou;

    card.append(formBody, thankYou);
    element.appendChild(card);

    parent.appendChild(element);
    this.container = element;
    this.submitBtn = submitBtn;
    this.syncRatingVisuals();
  }

  public unmount(): void {
    this.clearAutoReturnTimer();
    if (this.container) {
      this.container.remove();
      this.container = null;
      this.formBodyEl = null;
      this.thankYouEl = null;
      this.submitBtn = null;
      this.feedbackTextarea = null;
      this.ratingLabelEl = null;
      this.starButtons = [];
    }
    this.isSubmitting = false;
    this.pendingCompletionAnswers = null;
    this.hasDispatchedCompletion = false;
  }

  public show(): void {
    this.clearAutoReturnTimer();
    this.isSubmitting = false;
    this.pendingCompletionAnswers = null;
    this.hasDispatchedCompletion = false;
    this.selectedRating = SURVEY_CONSTANTS.RATING.DEFAULT;
    if (this.submitBtn) {
      this.submitBtn.disabled = false;
    }
    if (this.feedbackTextarea) {
      this.feedbackTextarea.value = "";
    }
    if (this.formBodyEl) {
      this.formBodyEl.hidden = false;
    }
    if (this.thankYouEl) {
      this.thankYouEl.hidden = true;
    }
    this.syncRatingVisuals();
    if (this.container) {
      this.container.classList.add(UI_CLASSES.SCREEN_ACTIVE);
      this.container.classList.remove(UI_CLASSES.SCREEN_HIDDEN);
    }
  }

  public hide(): void {
    this.clearAutoReturnTimer();
    if (this.container) {
      this.container.classList.remove(UI_CLASSES.SCREEN_ACTIVE);
      this.container.classList.add(UI_CLASSES.SCREEN_HIDDEN);
    }
  }

  public getElement(): HTMLElement | null {
    return this.container;
  }

  private syncRatingVisuals(): void {
    this.starButtons.forEach((btn, index) => {
      const value = index + SURVEY_CONSTANTS.RATING.MIN;
      const isLit = value <= this.selectedRating;
      const isSelected = value === this.selectedRating;
      btn.classList.toggle(UI_CLASSES.RATING_ACTIVE, isLit);
      btn.setAttribute("aria-checked", String(isSelected));
    });
    if (this.ratingLabelEl) {
      const labels = UI_TEXT.SURVEY_RATING_LABELS as Record<number, string>;
      this.ratingLabelEl.textContent = labels[this.selectedRating] ?? "";
    }
  }

  private enterThankYouState(answers: SurveyAnswers): void {
    this.pendingCompletionAnswers = answers;
    this.hasDispatchedCompletion = false;
    if (this.formBodyEl) {
      this.formBodyEl.hidden = true;
    }
    if (this.thankYouEl) {
      this.thankYouEl.hidden = false;
    }
    this.clearAutoReturnTimer();
    this.autoReturnTimerId = this.timer.schedule(() => {
      this.completeSurveyOnce();
    }, SURVEY_CONSTANTS.THANK_YOU_AUTO_RETURN_MS);
  }

  private completeSurveyOnce(): void {
    if (this.hasDispatchedCompletion || !this.pendingCompletionAnswers) {
      return;
    }
    this.hasDispatchedCompletion = true;
    const answers = this.pendingCompletionAnswers;
    this.pendingCompletionAnswers = null;
    this.clearAutoReturnTimer();
    this.dispatch(NavigationAction.COMPLETE_SURVEY, {
      surveyAnswers: answers,
    });
  }

  private clearAutoReturnTimer(): void {
    if (this.autoReturnTimerId !== null) {
      this.timer.cancel(this.autoReturnTimerId);
      this.autoReturnTimerId = null;
    }
  }
}
