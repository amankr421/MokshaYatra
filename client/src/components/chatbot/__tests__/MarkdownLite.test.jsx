import React from 'react'
import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import MarkdownLite, { safeChatHref } from '../MarkdownLite'

test('renders structured Markdown and treats raw HTML as text', () => {
  const { container } = render(<MarkdownLite text={[
    '## Plan', '', 'A **bold** and *gentle* visit.', '', '- First stop', '- Second stop', '',
    '3. Bring water', '4. Wear comfortable shoes', '',
    '| Place | Time |', '| --- | --- |', '| Temple | Morning |', '',
    '[Directory](/destinations) [Official](https://example.org) [Bad](javascript:alert(1))',
    '<img src=x onerror=alert(1)>',
  ].join('\n')} />)
  expect(screen.getByRole('heading', { name: 'Plan' })).toBeInTheDocument()
  expect(container.querySelector('strong')).toHaveTextContent('bold')
  expect(container.querySelector('em')).toHaveTextContent('gentle')
  expect(container.querySelector('ol')).toHaveAttribute('start', '3')
  expect(screen.getByRole('cell', { name: 'Morning' })).toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'Directory' })).toHaveAttribute('href', '/destinations')
  expect(screen.getByRole('link', { name: 'Official' })).toHaveAttribute('rel', 'noopener noreferrer')
  expect(screen.queryByRole('link', { name: 'Bad' })).not.toBeInTheDocument()
  expect(container.querySelector('img')).toBeNull()
  for (const href of ['//example.org', '/\\example.org', 'JaVaScRiPt:alert', 'data:text/html,x', 'https://user@example.org']) {
    expect(safeChatHref(href)).toBeNull()
  }
})
