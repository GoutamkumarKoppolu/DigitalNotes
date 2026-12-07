import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import App from '../../src/app/App'

test('first visit shows the welcome screen with no login step (P1-01)', async () => {
  render(<App />)
  expect(
    await screen.findByRole('heading', { name: 'Whiteboard' }),
  ).toBeTruthy()
  expect(screen.getByLabelText('Name your workspace')).toBeTruthy()
  expect(screen.queryByText(/sign in|log in/i)).toBeNull()
})
