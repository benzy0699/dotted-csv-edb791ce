import csv
import io
import tempfile
import unittest
from pathlib import Path

from converter import convert, convert_file


def table(source, **options):
    return list(csv.reader(io.StringIO(convert(source, **options), newline="")))


class ConverterTests(unittest.TestCase):
    def test_original_example(self):
        self.assertEqual(table('[{"id":1,"user":{"name":"Ada","age":30}},'
                               '{"id":2,"user":{"name":"Bob, Jr."},"active":true}]'),
                         [["active", "id", "user.age", "user.name"],
                          ["", "1", "30", "Ada"], ["true", "2", "", "Bob, Jr."]])

    def test_large_integers(self):
        self.assertEqual(table('[{"id":9007199254740993,"code":"000123"}]'),
                         [["code", "id"], ["000123", "9007199254740993"]])

    def test_exact_decimal(self):
        self.assertEqual(table('[{"v":0.123456789012345678901234567890}]')[1][0],
                         "0.123456789012345678901234567890")

    def test_distinct_dotted_key(self):
        result = table('[{"a.b":"flat","a":{"b":"nested"}}]')
        self.assertEqual(dict(zip(result[0], result[1])), {"a.b": "nested", r"a\.b": "flat"})

    def test_literal_backslash(self):
        result = table(r'[{"a\\b":1,"a.b":2,"a":{"b":3}}]')
        self.assertEqual(len(set(result[0])), 3)
        self.assertEqual(set(result[1]), {"1", "2", "3"})

    def test_array_exact_values(self):
        self.assertEqual(table('[{"x":[9007199254740993,0.12345678901234567890,false,null]}]')[1][0],
                         "[9007199254740993,0.12345678901234567890,false,null]")

    def test_empty_objects_and_missing(self):
        self.assertEqual(table('[{"a":{}},{"b":null},{}]'),
                         [["a", "b"], ["{}", ""], ["", ""], ["", ""]])

    def test_zero_false_empty(self):
        self.assertEqual(table('[{"x":0,"y":false,"z":""}]'),
                         [["x", "y", "z"], ["0", "false", ""]])

    def test_csv_quoting_unicode(self):
        self.assertEqual(table(r'[{"a,b":"hello, \"world\"\n你好","🦊":"é"}]'),
                         [["a,b", "🦊"], ['hello, "world"\n你好', "é"]])

    def test_empty_array(self):
        self.assertEqual(convert("[]"), "")

    def test_all_empty_rows_rejected(self):
        with self.assertRaisesRegex(ValueError, "No columns"):
            convert("[{},{}]")

    def test_duplicate_json_key_rejected(self):
        with self.assertRaisesRegex(ValueError, "Duplicate JSON key"):
            convert('[{"x":1,"x":2}]')

    def test_invalid_shape_rejected(self):
        for source in ("{}", "[null]", "[4]", "[[]]"):
            with self.subTest(source=source), self.assertRaises(ValueError):
                convert(source)

    def test_nonstandard_number_rejected(self):
        for n in ("NaN", "Infinity", "-Infinity"):
            with self.subTest(n=n), self.assertRaises(ValueError):
                convert('[{"x":' + n + "}]")

    def test_malformed_json_rejected(self):
        with self.assertRaises(ValueError):
            convert('[{"x":')

    def test_potential_formula_opt_in(self):
        source = '[{"=heading":"  =1+1","raw":-42,"text":"-0042"}]'
        self.assertEqual(table(source)[1], ["  =1+1", "-42", "-0042"])
        self.assertEqual(table(source, spreadsheet_safe=True),
                         [["'=heading", "raw", "text"], ["'  =1+1", "-42", "'-0042"]])

    def test_safe_header_collision_rejected(self):
        with self.assertRaisesRegex(ValueError, "duplicate columns"):
            convert('''[{"=x":1,"'=x":2}]''', spreadsheet_safe=True)

    def test_output_no_overwrite(self):
        with tempfile.TemporaryDirectory() as temp:
            source, dest = Path(temp) / "in.json", Path(temp) / "out.csv"
            source.write_text('[{"a":1}]')
            dest.write_text("keep")
            with self.assertRaises(FileExistsError):
                convert_file(source, dest)
            self.assertEqual(dest.read_text(), "keep")

    def test_failed_conversion_leaves_no_output(self):
        with tempfile.TemporaryDirectory() as temp:
            source, dest = Path(temp) / "in.json", Path(temp) / "out.csv"
            source.write_text("invalid")
            with self.assertRaises(ValueError):
                convert_file(source, dest)
            self.assertFalse(dest.exists())

    def test_file_round_trip(self):
        with tempfile.TemporaryDirectory() as temp:
            source, dest = Path(temp) / "in.json", Path(temp) / "out.csv"
            source.write_bytes(b'\xef\xbb\xbf[{"a":1}]')
            convert_file(source, dest)
            self.assertEqual(dest.read_bytes(), b"a\r\n1\r\n")


if __name__ == "__main__":
    unittest.main()
