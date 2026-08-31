using System.Text.Json.Nodes;
using Jastri.Core;

namespace Jastri.Test;

public class SchemaInferenceTests
{
    [Theory]
    [InlineData("\"hi\"", "string")]
    [InlineData("1", "integer")]
    [InlineData("5000000000", "integer")]  // larger than int, still whole
    [InlineData("1.5", "number")]
    [InlineData("1.0", "number")]          // the raw text decides, not the value
    [InlineData("true", "boolean")]
    [InlineData("null", "string")]         // null tells nothing; string is the safest guess
    public void Infer_Scalar_MapsToType(string dataJson, string expectedType)
    {
        JsonNode schema = SchemaInference.Infer(JsonNode.Parse(dataJson));
        Assert.Equal(expectedType, schema["type"]?.GetValue<string>());
    }

    [Fact]
    public void Infer_Object_BuildsProperties()
    {
        JsonNode schema = SchemaInference.Infer(JsonNode.Parse("""{ "name": "x", "count": 1 }"""));
        Assert.True(JsonNode.DeepEquals(schema, JsonNode.Parse("""
            {
              "type": "object",
              "properties": {
                "name": { "type": "string" },
                "count": { "type": "integer" }
              }
            }
            """)));
    }

    [Fact]
    public void Infer_Object_KeepsKeyOrder()
    {
        JsonNode schema = SchemaInference.Infer(JsonNode.Parse("""{ "zebra": 1, "apple": 1 }"""));
        List<string> keys = [];
        foreach (KeyValuePair<string, JsonNode?> property in (JsonObject)schema["properties"]!)
        {
            keys.Add(property.Key);
        }
        Assert.Equal(new[] { "zebra", "apple" }, keys);
    }

    [Fact]
    public void Infer_ArrayOfOneKind_CarriesItems()
    {
        JsonNode schema = SchemaInference.Infer(JsonNode.Parse("[1, 2, 3]"));
        Assert.True(JsonNode.DeepEquals(schema, JsonNode.Parse("""
            { "type": "array", "items": { "type": "integer" } }
            """)));
    }

    [Theory]
    [InlineData("""[1, "a"]""")]                                  // kinds differ
    [InlineData("""[{ "a": 1 }, { "b": 1 }]""")]                  // keys differ
    [InlineData("""[{ "a": 1 }, { "a": "x" }]""")]                // a key holds a different kind
    [InlineData("""[{ "a": { "x": 1 } }, { "a": { "y": 1 } }]""")] // they differ further down
    [InlineData("""[[1], ["a"]]""")]                              // their rows differ
    public void Infer_MixedArray_CarriesNoItems(string dataJson)
    {
        // reading the shape off the first element alone drew every later row wrong
        JsonNode schema = SchemaInference.Infer(JsonNode.Parse(dataJson));

        Assert.Equal("array", schema["type"]?.GetValue<string>());
        Assert.Null(schema["items"]);
    }

    [Theory]
    [InlineData("""[{ "a": 1, "b": 2 }, { "b": 2, "a": 1 }]""")]  // key order is not shape
    [InlineData("""[[1, 2], [3]]""")]                             // length is not shape
    [InlineData("""[[1], []]""")]                                 // an empty row disagrees with nothing
    [InlineData("""["a", null]""")]                               // null is drawn as text
    public void Infer_ArrayThatAgrees_CarriesItems(string dataJson)
    {
        JsonNode schema = SchemaInference.Infer(JsonNode.Parse(dataJson));

        Assert.NotNull(schema["items"]);
    }

    [Fact]
    public void Infer_EmptyArray_HasNoItems()
    {
        JsonNode schema = SchemaInference.Infer(JsonNode.Parse("[]"));
        Assert.Equal("array", schema["type"]?.GetValue<string>());
        Assert.Null(schema["items"]);
    }

    [Fact]
    public void Infer_ArrayOfObjects_Nests()
    {
        JsonNode schema = SchemaInference.Infer(JsonNode.Parse("""
            [ { "url": "a", "visible": true } ]
            """));
        Assert.True(JsonNode.DeepEquals(schema, JsonNode.Parse("""
            {
              "type": "array",
              "items": {
                "type": "object",
                "properties": {
                  "url": { "type": "string" },
                  "visible": { "type": "boolean" }
                }
              }
            }
            """)));
    }
}
