const rules = require('./webpack.rules')

rules.push({
  test: /\.css$/,
  use: [{ loader: 'style-loader' }, { loader: 'css-loader' }],
})

rules.push({
  test: /\.woff2?$/i,
  type: 'asset/resource',
})

module.exports = {
  module: {
    rules,
  },
  target: 'electron-renderer',
  resolve: {
    extensions: ['.js', '.ts', '.jsx', '.tsx', '.css'],
    alias: {
      '@aws-sdk/client-s3': false,
      'playwright-core': false,
    },
  },
  externals: {
    'win-ca': 'commonjs win-ca',
  },
}
