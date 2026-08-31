using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Test;

public class SchemaParserTests
{
    private const string SampleSchemaJson = """
        {
          "type": "object",
          "title": "Site",
          "required": ["title"],
          "properties": {
            "title": {
              "type": "string",
              "title": "Site title",
              "description": "Shown in the browser tab",
              "default": "Hello",
              "minLength": 1,
              "maxLength": 60
            },
            "colour": { "type": "string", "x-widget": "colour" },
            "level": { "type": "integer", "minimum": 0, "maximum": 10, "multipleOf": 2 },
            "ratio": { "type": "number" },
            "visible": { "type": "boolean" },
            "kind": { "type": "string", "enum": ["blog", "shop"] },
            "when": { "type": "string", "format": "date-time" },
            "tags": { "type": "array", "items": { "type": "string" } },
            "links": {
              "type": "array",
              "items": {
                "type": "object",
                "properties": { "url": { "type": "string" } }
              }
            }
          }
        }
        """;

    private static FieldSchema ParseSample()
    {
        return SchemaParser.Parse(JsonNode.Parse(SampleSchemaJson)!);
    }

    private static FieldSchema Child(FieldSchema parent, string key)
    {
        foreach (FieldSchema child in parent.Children)
        {
            if (child.Key == key)
                return child;
        }
        throw new Xunit.Sdk.XunitException($"No child with key: {key}");
    }

    // --- Kinds and structure ---

    [Fact]
    public void Parse_RootObject_HasKindAndLabel()
    {
        FieldSchema root = ParseSample();
        Assert.Equal(FieldKind.Object, root.Kind);
        Assert.Equal("Site", root.Label);
    }

    [Fact]
    public void Parse_ChildrenFollowPropertyOrder()
    {
        FieldSchema root = ParseSample();
        string[] keys = new string[root.Children.Count];
        for (int index = 0; index < root.Children.Count; index++)
        {
            keys[index] = root.Children[index].Key;
        }
        Assert.Equal(
            new[] { "title", "colour", "level", "ratio", "visible", "kind", "when", "tags", "links" },
            keys);
    }

    [Fact]
    public void Parse_ScalarKinds_MapFromType()
    {
        FieldSchema root = ParseSample();
        Assert.Equal(FieldKind.String, Child(root, "title").Kind);
        Assert.Equal(FieldKind.Integer, Child(root, "level").Kind);
        Assert.Equal(FieldKind.Number, Child(root, "ratio").Kind);
        Assert.Equal(FieldKind.Boolean, Child(root, "visible").Kind);
    }

    [Fact]
    public void Parse_ArrayItems_ParsesElementSchema()
    {
        FieldSchema tags = Child(ParseSample(), "tags");
        Assert.Equal(FieldKind.Array, tags.Kind);
        Assert.NotNull(tags.Items);
        Assert.Equal(FieldKind.String, tags.Items!.Kind);
    }

    [Fact]
    public void Parse_ArrayOfObjects_ParsesNestedChildren()
    {
        FieldSchema links = Child(ParseSample(), "links");
        Assert.Equal(FieldKind.Object, links.Items!.Kind);
        Assert.Single(links.Items.Children);
        Assert.Equal("url", links.Items.Children[0].Key);
    }

    // --- Field attributes ---

    [Fact]
    public void Parse_TitleBecomesLabel()
    {
        Assert.Equal("Site title", Child(ParseSample(), "title").Label);
    }

    [Fact]
    public void Parse_MissingTitle_LabelFallsBackToKey()
    {
        Assert.Equal("colour", Child(ParseSample(), "colour").Label);
    }

    [Fact]
    public void Parse_DescriptionAndDefault()
    {
        FieldSchema title = Child(ParseSample(), "title");
        Assert.Equal("Shown in the browser tab", title.Description);
        Assert.Equal("Hello", title.Default?.GetValue<string>());
    }

    [Fact]
    public void Parse_RequiredMarksOnlyListedChildren()
    {
        FieldSchema root = ParseSample();
        Assert.True(Child(root, "title").Required);
        Assert.False(Child(root, "colour").Required);
    }

    [Fact]
    public void Parse_StringConstraints()
    {
        FieldSchema title = Child(ParseSample(), "title");
        Assert.Equal(1, title.MinLength);
        Assert.Equal(60, title.MaxLength);
    }

    [Fact]
    public void Parse_NumberConstraints()
    {
        FieldSchema level = Child(ParseSample(), "level");
        Assert.Equal(0, level.Minimum);
        Assert.Equal(10, level.Maximum);
        Assert.Equal(2, level.MultipleOf);
    }

    [Fact]
    public void Parse_EnumValues()
    {
        Assert.Equal(new[] { "blog", "shop" }, Child(ParseSample(), "kind").EnumValues);
    }

    [Fact]
    public void Parse_Format()
    {
        Assert.Equal("date-time", Child(ParseSample(), "when").Format);
    }

    [Fact]
    public void Parse_Widget()
    {
        Assert.Equal("colour", Child(ParseSample(), "colour").Widget);
    }

    [Fact]
    public void Parse_DefaultIsCloned()
    {
        JsonNode schemaNode = JsonNode.Parse("""{ "type": "string", "default": "original" }""")!;
        FieldSchema parsed = SchemaParser.Parse(schemaNode);
        schemaNode["default"] = JsonNode.Parse("\"mutated\"");
        Assert.Equal("original", parsed.Default?.GetValue<string>());
    }

    // --- Separator and hidden ---

    private const string LayoutSchemaJson = """
        {
          "type": "object",
          "properties": {
            "_sep_1": { "x-widget": "separator", "title": "Publishing" },
            "title": { "type": "string" },
            "draft": { "type": "boolean", "x-hidden": true },
            "shown": { "type": "boolean", "x-hidden": false }
          }
        }
        """;

    private static FieldSchema ParseLayout()
    {
        return SchemaParser.Parse(JsonNode.Parse(LayoutSchemaJson)!);
    }

    [Fact]
    public void Parse_SeparatorWidget_SetsIsSeparator()
    {
        Assert.True(Child(ParseLayout(), "_sep_1").IsSeparator);
    }

    [Fact]
    public void Parse_SeparatorKeepsItsTitle()
    {
        // The title is the caption drawn on the rule.
        Assert.Equal("Publishing", Child(ParseLayout(), "_sep_1").Label);
    }

    [Fact]
    public void Parse_OtherWidget_IsNotASeparator()
    {
        Assert.False(Child(ParseSample(), "colour").IsSeparator);
    }

    [Fact]
    public void Parse_HiddenTrue_SetsHidden()
    {
        Assert.True(Child(ParseLayout(), "draft").Hidden);
    }

    [Fact]
    public void Parse_HiddenFalse_IsNotHidden()
    {
        Assert.False(Child(ParseLayout(), "shown").Hidden);
    }

    [Fact]
    public void Parse_NoHiddenKeyword_IsNotHidden()
    {
        Assert.False(Child(ParseLayout(), "title").Hidden);
    }

    [Fact]
    public void Parse_HiddenAndSeparator_AreKnownKeywords()
    {
        Assert.Empty(Child(ParseLayout(), "_sep_1").UnknownKeywords);
        Assert.Empty(Child(ParseLayout(), "draft").UnknownKeywords);
    }

    // --- Unknown keywords ---

    [Fact]
    public void Parse_UnknownKeywords_AreCollectedNotFatal()
    {
        FieldSchema parsed = SchemaParser.Parse(JsonNode.Parse("""
            { "type": "string", "$comment": "hi", "writeOnly": true }
            """)!);
        Assert.Equal(FieldKind.String, parsed.Kind);
        Assert.Equal(new[] { "$comment", "writeOnly" }, parsed.UnknownKeywords);
    }

    [Fact]
    public void Parse_SupportedKeywords_AreNotUnknown()
    {
        FieldSchema title = Child(ParseSample(), "title");
        Assert.Empty(title.UnknownKeywords);
    }

    // --- Missing type ---

    [Fact]
    public void Parse_MissingType_WithProperties_GuessesObject()
    {
        FieldSchema parsed = SchemaParser.Parse(JsonNode.Parse("""
            { "properties": { "a": { "type": "string" } } }
            """)!);
        Assert.Equal(FieldKind.Object, parsed.Kind);
        Assert.Single(parsed.Children);
    }

    [Fact]
    public void Parse_MissingType_WithItems_GuessesArray()
    {
        FieldSchema parsed = SchemaParser.Parse(JsonNode.Parse("""
            { "items": { "type": "string" } }
            """)!);
        Assert.Equal(FieldKind.Array, parsed.Kind);
        Assert.NotNull(parsed.Items);
    }

    [Fact]
    public void Parse_MissingType_Bare_GuessesString()
    {
        FieldSchema parsed = SchemaParser.Parse(JsonNode.Parse("{}")!);
        Assert.Equal(FieldKind.String, parsed.Kind);
    }

    [Fact]
    public void Parse_RowLabel_LandsOnTheRowShape()
    {
        FieldSchema parsed = SchemaParser.Parse(JsonNode.Parse("""
            {
              "type": "array",
              "items": {
                "type": "object",
                "x-row-label": "host",
                "properties": { "host": { "type": "string" } }
              }
            }
            """)!);

        Assert.Null(parsed.RowLabelKey);
        Assert.Equal("host", parsed.Items?.RowLabelKey);
    }

    [Fact]
    public void Parse_RowLabel_IsAKnownKeyword()
    {
        FieldSchema parsed = SchemaParser.Parse(JsonNode.Parse("""
            { "type": "object", "x-row-label": "host", "properties": { "host": { "type": "string" } } }
            """)!);

        Assert.Empty(parsed.UnknownKeywords);
    }
}
