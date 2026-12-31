import { screen } from '@testing-library/react';
import { lazy, ComponentType } from 'react';
import { render } from 'test/test-utils';

import { config, setEchoSrv } from '@grafana/runtime';

import { Echo } from '../services/echo/Echo';

import { GrafanaRoute, Props } from './GrafanaRoute';
import { GrafanaRouteComponentProps } from './types';

const mockLocation = {
  search: '?query=hello&test=asd',
  pathname: '',
  state: undefined,
  hash: '',
};
function setup(overrides: Partial<Props>) {
  const props: Props = {
    location: mockLocation,
    route: {
      path: '/',
      component: () => <div />,
    },
    ...overrides,
  };

  render(<GrafanaRoute {...props} />);
}

describe('GrafanaRoute', () => {
  beforeEach(() => {
    setEchoSrv(new Echo());
  });

  it('Parses search', () => {
    let capturedProps: GrafanaRouteComponentProps;
    const PageComponent = (props: GrafanaRouteComponentProps) => {
      capturedProps = props;
      return <div />;
    };

    setup({ route: { component: PageComponent, path: '' } });
    expect(capturedProps!.queryParams.query).toBe('hello');
  });

  it('Shows loading on lazy load', async () => {
    const PageComponent = lazy(() => {
      return new Promise<{ default: ComponentType }>(() => {});
    });

    setup({ route: { component: PageComponent, path: '' } });

    expect(await screen.findByLabelText('Loading')).toBeInTheDocument();
  });

  it('Shows error on page error', async () => {
    const PageComponent = () => {
      throw new Error('Page threw error');
    };

    const consoleError = jest.fn();
    jest.spyOn(console, 'error').mockImplementation(consoleError);

    setup({ route: { component: PageComponent, path: '' } });

    expect(await screen.findByRole('heading', { name: 'An unexpected error happened' })).toBeInTheDocument();
    expect(consoleError).toHaveBeenCalled();
  });

  // NI fork: iframe route synchronization
  describe('iframe route synchronization', () => {
    const originalLocation = window.location;
    const originalAppSubUrl = config.appSubUrl;
    const reload = jest.fn();
    let postMessage: jest.SpyInstance;

    function setupAtPath(pathname: string) {
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { origin: 'http://localhost', pathname, reload },
      });
      setup({});
    }

    beforeEach(() => {
      config.appSubUrl = '/dashboardhost';
      reload.mockClear();
      postMessage = jest.spyOn(window.parent, 'postMessage').mockImplementation();
      jest.spyOn(console, 'log').mockImplementation();
    });

    afterEach(() => {
      Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
      config.appSubUrl = originalAppSubUrl;
      jest.restoreAllMocks();
    });

    it.each(['/dashboardhost', '/dashboardhost/d/123/my-dashboard'])(
      'tells the iframe host to sync its route for %s',
      (pathname) => {
        setupAtPath(pathname);

        expect(postMessage).toHaveBeenCalledWith({ type: 'iframeNavigate' }, 'http://localhost');
        expect(reload).not.toHaveBeenCalled();
      }
    );

    it.each(['/locations/', '/dashboardhostother'])('loads %s as a normal page', (pathname) => {
      setupAtPath(pathname);

      expect(reload).toHaveBeenCalled();
      expect(postMessage).not.toHaveBeenCalledWith({ type: 'iframeNavigate' }, expect.anything());
    });
  });
});
