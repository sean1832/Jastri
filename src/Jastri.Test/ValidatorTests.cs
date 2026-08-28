using System.Diagnostics;
using Jastri.Core;

namespace Jastri.Test;

public class ValidatorTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "required": ["title"],
          "properties": {
            "title": { "type": "string", "minLength": 3, "maxLength": 5 },
            "kind": { "type": "string", "enum": ["blog", "shop"] },
            "code": { "type": "string", "pattern": "^[a-z]+$" },
            "level": { "type": "integer", "minimum": 0, "maximum": 10, "multipleOf": 2 },
            "ratio": { "type": "number" },
            "visible": { "type": "boolean" },
            "tags": { "type": "array", "items": { "type": "string" } },
            "site": {
              "type": "object",
              "required": ["name"],
              "properties": { "name": { "type": "string" } }
            }
          }
        }
        """;

    private static Document Make(string dataJson)
    {
        return Document.Parse(dataJson, SchemaJson);
    }

    private static ValidationError Single(Document document)
    {
        IReadOnlyList<ValidationError> errors = document.Validate();
        Assert.Single(errors);
        return errors[0];
    }

    // --- Whole document ---

    [Fact]
    public void Validate_ValidDocument_NoErrors()
    {
        Document document = Make("""
            {
              "title": "abcd",
              "kind": "blog",
              "code": "ok",
              "level": 4,
              "ratio": 1.5,
              "visible": true,
              "tags": ["x"],
              "site": { "name": "n" }
            }
            """);
        Assert.Empty(document.Validate());
    }

    [Fact]
    public void Validate_MissingRequired_ReportsChildPointer()
    {
        ValidationError error = Single(Make("""{ "kind": "blog" }"""));
        Assert.Equal("/title", error.Pointer);
        Assert.Contains("required", error.Message);
    }

    [Fact]
    public void Validate_MissingOptional_NoError()
    {
        Assert.Empty(Make("""{ "title": "abcd" }""").Validate());
    }

    [Fact]
    public void Validate_WrongKind_Reports()
    {
        ValidationError error = Single(Make("""{ "title": 5 }"""));
        Assert.Equal("/title", error.Pointer);
    }

    [Theory]
    [InlineData(""" { "title": "ab" } """, "/title")]              // under minLength
    [InlineData(""" { "title": "abcdef" } """, "/title")]          // over maxLength
    [InlineData(""" { "title": "abcd", "kind": "wiki" } """, "/kind")]      // not in enum
    [InlineData(""" { "title": "abcd", "code": "ABC" } """, "/code")]       // pattern miss
    [InlineData(""" { "title": "abcd", "level": -2 } """, "/level")]        // under minimum
    [InlineData(""" { "title": "abcd", "level": 12 } """, "/level")]        // over maximum
    [InlineData(""" { "title": "abcd", "level": 3 } """, "/level")]         // not a multiple of 2
    [InlineData(""" { "title": "abcd", "level": 2.5 } """, "/level")]       // not whole
    [InlineData(""" { "title": "abcd", "visible": "yes" } """, "/visible")] // not boolean
    [InlineData(""" { "title": "abcd", "tags": "x" } """, "/tags")]         // not a list
    [InlineData(""" { "title": "abcd", "site": [] } """, "/site")]          // not a group
    public void Validate_BrokenRule_ReportsPointer(string dataJson, string expectedPointer)
    {
        // One bad value may break more than one rule. Every error must point at it.
        IReadOnlyList<ValidationError> errors = Make(dataJson).Validate();
        Assert.NotEmpty(errors);
        foreach (ValidationError error in errors)
        {
            Assert.Equal(expectedPointer, error.Pointer);
        }
    }

    [Fact]
    public void Validate_WholeNumberWithDecimalPoint_IsValidInteger()
    {
        // 4.0 is a whole value. The raw text form does not matter here.
        Assert.Empty(Make("""{ "title": "abcd", "level": 4.0 }""").Validate());
    }

    [Fact]
    public void Validate_ArrayElement_ReportsElementPointer()
    {
        ValidationError error = Single(Make("""{ "title": "abcd", "tags": ["ok", 5] }"""));
        Assert.Equal("/tags/1", error.Pointer);
    }

    [Fact]
    public void Validate_NestedRequired_ReportsNestedPointer()
    {
        ValidationError error = Single(Make("""{ "title": "abcd", "site": {} }"""));
        Assert.Equal("/site/name", error.Pointer);
        Assert.Contains("required", error.Message);
    }

    [Fact]
    public void Validate_UnknownDataKeys_AreIgnored()
    {
        Assert.Empty(Make("""{ "title": "abcd", "extra": 123 }""").Validate());
    }

    [Fact]
    public void Validate_JsonNullValue_IsAccepted()
    {
        // v1 decision: null passes every kind. The form shows an empty field.
        Assert.Empty(Make("""{ "title": "abcd", "kind": null, "level": null }""").Validate());
    }

    [Fact]
    public void Validate_TwoProblems_TwoErrors()
    {
        // 12 is a multiple of 2, so it breaks exactly one rule: the maximum.
        Document document = Make("""{ "title": "ab", "level": 12 }""");
        Assert.Equal(2, document.Validate().Count);
    }

    [Fact]
    public void Validate_EscapedKey_ReportsEscapedPointer()
    {
        Document document = Document.Parse(
            """{ "a/b": "text" }""",
            """{ "type": "object", "properties": { "a/b": { "type": "integer" } } }""");
        IReadOnlyList<ValidationError> errors = document.Validate();
        Assert.Single(errors);
        Assert.Equal("/a~1b", errors[0].Pointer);
    }

    // --- Separator and hidden ---

    private const string LayoutSchemaJson = """
        {
          "type": "object",
          "required": ["_sep_1", "draft"],
          "properties": {
            "_sep_1": { "x-widget": "separator", "title": "Publishing" },
            "draft": { "type": "boolean", "x-hidden": true },
            "level": { "type": "integer", "x-hidden": true, "maximum": 10 }
          }
        }
        """;

    [Fact]
    public void Validate_Separator_IsSkipped()
    {
        // A separator holds no value, so a missing key is not a problem even when required lists it.
        Document document = Document.Parse("""{ "draft": true }""", LayoutSchemaJson);
        Assert.Empty(document.Validate());
    }

    [Fact]
    public void Validate_Separator_WithStrayDataValue_IsStillSkipped()
    {
        Document document = Document.Parse("""{ "_sep_1": 123, "draft": true }""", LayoutSchemaJson);
        Assert.Empty(document.Validate());
    }

    [Fact]
    public void Validate_HiddenField_StillChecksRules()
    {
        // Hiding a field must not let it become an invisible broken field.
        Document document = Document.Parse("""{ "draft": true, "level": 99 }""", LayoutSchemaJson);
        ValidationError error = Single(document);
        Assert.Equal("/level", error.Pointer);
    }

    [Fact]
    public void Validate_HiddenRequiredField_IsStillRequired()
    {
        Document document = Document.Parse("""{ }""", LayoutSchemaJson);
        ValidationError error = Single(document);
        Assert.Equal("/draft", error.Pointer);
        Assert.Contains("required", error.Message);
    }

    // --- One field ---

    [Fact]
    public void ValidateField_ChecksOnlyThatField()
    {
        Document document = Make("""{ "title": "ab", "level": 12 }""");
        IReadOnlyList<ValidationError> errors = document.Validate("/level");
        Assert.Single(errors);
        Assert.Equal("/level", errors[0].Pointer);
    }

    [Fact]
    public void ValidateField_MissingRequired_Reports()
    {
        Document document = Make("""{ "kind": "blog" }""");
        IReadOnlyList<ValidationError> errors = document.Validate("/title");
        Assert.Single(errors);
        Assert.Contains("required", errors[0].Message);
    }

    [Fact]
    public void ValidateField_MissingOptional_NoError()
    {
        Assert.Empty(Make("""{ "title": "abcd" }""").Validate("/kind"));
    }

    [Fact]
    public void ValidateField_PointerOutsideSchema_NoError()
    {
        Assert.Empty(Make("""{ "title": "abcd" }""").Validate("/mystery"));
    }

    [Fact]
    public void ValidateField_ArrayElement_UsesItemSchema()
    {
        Document document = Make("""{ "title": "abcd", "tags": ["ok", 5] }""");
        IReadOnlyList<ValidationError> errors = document.Validate("/tags/1");
        Assert.Single(errors);
        Assert.Equal("/tags/1", errors[0].Pointer);
    }

    [Fact]
    public void ValidateField_CatastrophicPattern_GivesUpInsteadOfHanging()
    {
        // A schema author can write a pattern that backtracks for hours. Validation must give up on it.
        const string schemaJson = """
            {
              "type": "object",
              "properties": {
                "code": { "type": "string", "pattern": "^(a+)+$" }
              }
            }
            """;
        string dataJson = $$"""{ "code": "{{new string('a', 40)}}!" }""";
        Document document = Document.Parse(dataJson, schemaJson);

        Stopwatch stopwatch = Stopwatch.StartNew();
        IReadOnlyList<ValidationError> errors = document.Validate("/code");
        stopwatch.Stop();

        Assert.Empty(errors);
        Assert.True(stopwatch.Elapsed < TimeSpan.FromSeconds(5), $"Validation took {stopwatch.Elapsed}, so the pattern timeout did not apply.");
    }

    // --- Number backings ---

    // A JsonValue only answers TryGetValue for the CLR type behind it, so every backing needs a check.

    [Fact]
    public void Validate_IntegerWrittenAsInt_Passes()
    {
        Document document = Make("""{ "title": "abc", "level": 0 }""");
        document.Set("/level", 4);
        Assert.Empty(document.Validate("/level"));
    }

    [Fact]
    public void Validate_IntegerWrittenAsDecimal_Passes()
    {
        Document document = Make("""{ "title": "abc", "level": 0 }""");
        document.Set("/level", 4m);
        Assert.Empty(document.Validate("/level"));
    }

    [Fact]
    public void Validate_IntegerWrittenAsLong_Passes()
    {
        Document document = Make("""{ "title": "abc", "level": 0 }""");
        document.Set("/level", 4L);
        Assert.Empty(document.Validate("/level"));
    }

    [Fact]
    public void Validate_NumberWrittenAsDecimal_Passes()
    {
        Document document = Make("""{ "title": "abc", "ratio": 0 }""");
        document.Set("/ratio", 1.5m);
        Assert.Empty(document.Validate("/ratio"));
    }

    [Fact]
    public void Validate_DecimalBreaksTheBound_ReportsIt()
    {
        Document document = Make("""{ "title": "abc", "level": 0 }""");
        document.Set("/level", 12m);
        Assert.Equal("Must be smaller than 10", document.Validate("/level")[0].Message);
    }

    [Fact]
    public void Validate_DecimalIsNotWhole_ReportsIt()
    {
        Document document = Make("""{ "title": "abc", "level": 0 }""");
        document.Set("/level", 2.5m);
        Assert.Equal("Must be a whole number", document.Validate("/level")[0].Message);
    }

    [Fact]
    public void Validate_TextInANumberField_ReportsIt()
    {
        Document document = Make("""{ "title": "abc", "ratio": "nope" }""");
        Assert.Equal("Must be a number", document.Validate("/ratio")[0].Message);
    }
}
