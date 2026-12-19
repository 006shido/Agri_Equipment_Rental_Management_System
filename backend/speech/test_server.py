import io
import unittest
import wave
from server import decode_bounded


def recording(seconds):
    output = io.BytesIO()
    with wave.open(output, 'wb') as audio:
        audio.setnchannels(1)
        audio.setsampwidth(2)
        audio.setframerate(16000)
        audio.writeframes(b'\x00\x00' * int(seconds * 16000))
    return output.getvalue()


class AudioLimits(unittest.TestCase):
    def test_valid_wav_decodes_to_float_audio(self):
        audio = decode_bounded(recording(1))
        self.assertEqual(len(audio), 16000)
        self.assertEqual(str(audio.dtype), 'float32')

    def test_long_recordings_are_stopped_during_decode(self):
        with self.assertRaisesRegex(ValueError, '45 seconds'):
            decode_bounded(recording(46))

    def test_short_recordings_are_rejected(self):
        with self.assertRaisesRegex(ValueError, 'too short'):
            decode_bounded(recording(.01))


if __name__ == '__main__':
    unittest.main()
