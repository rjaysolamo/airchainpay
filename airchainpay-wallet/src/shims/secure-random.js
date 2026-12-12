import 'react-native-get-random-values';

const secureRandom = {
  getRandomValues(buffer) {
    const cryptoObject = globalThis.crypto;
    if (!cryptoObject || typeof cryptoObject.getRandomValues !== 'function') {
      throw new Error('Cryptographically secure random number generation is unavailable');
    }
    return cryptoObject.getRandomValues(buffer);
  }
};

export default secureRandom;
