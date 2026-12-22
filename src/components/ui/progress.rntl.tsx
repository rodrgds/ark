import { describe, expect, mock, test } from 'bun:test';
import * as React from 'react';
import { installCommonRntlMocks } from '@/test/rntl-mocks';

installCommonRntlMocks(mock);

const { render } = await import('@testing-library/react-native');
const { Progress } = await import('@/components/ui/progress');

describe('Progress', () => {
  test('exposes bounded percentage progress to assistive technology', async () => {
    const view = await render(<Progress value={1.5} accessibilityLabel="Download progress" />);
    const progress = view.getByLabelText('Download progress');

    expect(progress.props.accessibilityRole).toBe('progressbar');
    expect(progress.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 100 });
  });
});
