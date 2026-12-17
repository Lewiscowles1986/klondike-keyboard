import type { Config } from 'jest';

/** Unit tests only, with every option at its default except these; the end-to-end suite runs under Playwright. */
const config: Config = {
  clearMocks: true,
  collectCoverage: true,
  coverageDirectory: 'coverage',
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  testEnvironment: 'jsdom',
  testPathIgnorePatterns: ['/node_modules/', '/e2e/'],
  transform: {
    '^.+\\.tsx?$': 'ts-jest',
  },
};

export default config;
