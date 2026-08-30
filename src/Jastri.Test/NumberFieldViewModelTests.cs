using System.Text.Json.Nodes;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class NumberFieldViewModelTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "count": { "type": "integer", "title": "How many", "minimum": 0, "maximum": 10, "multipleOf": 2 },
            "ratio": { "type": "number" },
            "plain": { "type": "integer" }
          }
        }
        """;

    private const string DataJson = """
        { "count": 4, "ratio": 1.5, "plain": 1 }
        """;

    private static NumberFieldViewModel Field(string key, out Document document)
    {
        document = Document.Parse(DataJson, SchemaJson);
        foreach (FieldSchema child in document.Schema.Children)
        {
            if (child.Key == key)
                return new NumberFieldViewModel(document, child, "/" + key);
        }
        throw new ArgumentException($"No such key: {key}", nameof(key));
    }

    // --- Value ---

    [Fact]
    public void Value_Get_ReadsTheDocument()
    {
        NumberFieldViewModel field = Field("count", out Document _);
        Assert.Equal(4m, field.Value);
    }

    [Fact]
    public void Value_FractionalData_ReadsTheFraction()
    {
        NumberFieldViewModel field = Field("ratio", out Document _);
        Assert.Equal(1.5m, field.Value);
    }

    [Fact]
    public void Value_Set_WritesThroughTheDocument()
    {
        NumberFieldViewModel field = Field("count", out Document document);
        field.Value = 6m;
        Assert.Equal(6m, document.Root["count"]?.GetValue<decimal>());
    }

    [Fact]
    public void Value_SetTheSameNumber_WritesNothing()
    {
        NumberFieldViewModel field = Field("count", out Document document);
        field.Value = 4m;
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Value_TextInTheData_ReadsNull()
    {
        Document document = Document.Parse("""{ "count": "nope" }""", SchemaJson);
        var field = new NumberFieldViewModel(document, document.Schema.Children[0], "/count");
        Assert.Null(field.Value);
    }

    [Fact]
    public void Value_MissingKey_ReadsNull()
    {
        Document document = Document.Parse("""{ "ratio": 1.5 }""", SchemaJson);
        var field = new NumberFieldViewModel(document, document.Schema.Children[0], "/count");
        Assert.Null(field.Value);
    }

    [Fact]
    public void Value_SetOnAMissingKey_AddsTheKey()
    {
        Document document = Document.Parse("""{ "ratio": 1.5 }""", SchemaJson);
        var field = new NumberFieldViewModel(document, document.Schema.Children[0], "/count");
        field.Value = 8m;
        Assert.Equal(8m, document.Root["count"]?.GetValue<decimal>());
    }

    [Fact]
    public void RefreshValue_Always_RaisesValueChanged()
    {
        NumberFieldViewModel field = Field("count", out Document _);
        List<string?> names = [];
        field.PropertyChanged += (_, arguments) => names.Add(arguments.PropertyName);
        field.RefreshValue();
        Assert.Equal([nameof(NumberFieldViewModel.Value)], names);
    }

    // --- Spinner settings ---

    [Fact]
    public void Bounds_FromSchema_UseTheSchemaNumbers()
    {
        NumberFieldViewModel field = Field("count", out Document _);
        Assert.Equal(0m, field.Minimum);
        Assert.Equal(10m, field.Maximum);
        Assert.Equal(2m, field.Increment);
    }

    [Fact]
    public void Bounds_SchemaSetsNone_SpanTheWholeRange()
    {
        NumberFieldViewModel field = Field("ratio", out Document _);
        Assert.Equal(decimal.MinValue, field.Minimum);
        Assert.Equal(decimal.MaxValue, field.Maximum);
        Assert.Equal(1m, field.Increment);
    }

    // --- Error ---

    [Fact]
    public void RefreshError_ValueBreaksARule_ReportsTheMessage()
    {
        NumberFieldViewModel field = Field("count", out Document _);
        field.Value = 12m;
        field.RefreshError();
        Assert.Equal("Must be 10 or less", field.Error);
    }

    [Fact]
    public void RefreshError_ValueIsGoodAgain_ClearsTheMessage()
    {
        NumberFieldViewModel field = Field("plain", out Document _);
        field.Value = 2.5m;
        field.RefreshError();
        Assert.Equal("Must be a whole number", field.Error);

        field.Value = 3m;
        field.RefreshError();
        Assert.Null(field.Error);
        Assert.False(field.HasError);
    }

    // --- Through the form ---

    [Fact]
    public void Form_BadThenGoodNumber_ClearsTheMessage()
    {
        Document document = Document.Parse(DataJson, SchemaJson);
        using var form = new DocumentViewModel(document);
        var field = (NumberFieldViewModel)form.Fields[2];   // plain

        field.Value = 2.5m;
        Assert.Equal("Must be a whole number", field.Error);

        field.Value = 3m;
        Assert.Null(field.Error);
    }

    [Fact]
    public void Form_EveryKind_GetsItsOwnViewModel()
    {
        Document document = Document.Parse(
            """{ "text": "a", "count": 1, "ratio": 1.5, "flag": true }""");
        using var form = new DocumentViewModel(document);

        Assert.IsType<StringFieldViewModel>(form.Fields[0]);
        Assert.IsType<NumberFieldViewModel>(form.Fields[1]);
        Assert.IsType<NumberFieldViewModel>(form.Fields[2]);
        Assert.IsType<BooleanFieldViewModel>(form.Fields[3]);
    }
}
