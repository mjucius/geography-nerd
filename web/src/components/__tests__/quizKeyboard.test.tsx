import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QuizContainer } from '../QuizContainer';
import { question } from '../../test-fixtures';

vi.mock('../../services/quizService', () => ({
  generateQuestions: async () => [question, question],
}));

describe('playing the quiz by keyboard', () => {
  beforeEach(() => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  });

  it('keeps focus in the quiz from the first question to the results', async () => {
    const user = userEvent.setup();
    render(<QuizContainer />);

    expect(await screen.findByRole('heading', { level: 2 })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole('button', { name: /North/ })).toHaveFocus();
    await user.keyboard('{Enter}');

    const next = screen.getByRole('button', { name: 'Next Question' });
    expect(next).toHaveFocus();
    expect(next).toHaveAccessibleDescription(/correct/i);
    await user.keyboard('{Enter}');

    expect(screen.getByText('Question 2 of 2')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2 })).toHaveFocus();
    await user.tab();
    await user.keyboard('{Enter}');

    expect(screen.getByRole('button', { name: 'Complete Quiz' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('region', { name: /Quiz results/ })).toHaveFocus();
  });

  it('does not skip the result when Enter is held down on an answer', async () => {
    const user = userEvent.setup();
    render(<QuizContainer />);

    await screen.findByRole('heading', { level: 2 });
    await user.tab();
    await user.keyboard('{Enter>5/}');

    expect(screen.getByText('Question 1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next Question' })).toHaveFocus();
  });
});
