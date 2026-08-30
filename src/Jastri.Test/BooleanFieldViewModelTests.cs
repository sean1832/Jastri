using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Test;

public class BooleanFieldViewModelTests
{
    private const string SchemaJson = """
        {
          "type": "object",
          "properties": {
            "visible": { "type": "boolean", "title": "Show in menu" }
          }
        }
        """;

    private static BooleanFieldViewModel Field(string dataJson, out Document document)
    {
        document = Document.Parse(dataJson, SchemaJson);
        return new BooleanFieldViewModel(document, document.Schema.Children[0], "/visible");
    }

    [Fact]
    public void Value_Get_ReadsTheDocument()
    {
        BooleanFieldViewModel field = Field("""{ "visible": true }""", out Document _);
        Assert.True(field.Value);
    }

    [Fact]
    public void Value_Set_WritesThroughTheDocument()
    {
        BooleanFieldViewModel field = Field("""{ "visible": true }""", out Document document);
        field.Value = false;
        Assert.False(document.Root["visible"]?.GetValue<bool>());
    }

    [Fact]
    public void Value_SetTheSameFlag_WritesNothing()
    {
        BooleanFieldViewModel field = Field("""{ "visible": true }""", out Document document);
        field.Value = true;
        Assert.False(document.CanUndo);
    }

    [Fact]
    public void Value_TextInTheData_ReadsOff()
    {
        BooleanFieldViewModel field = Field("""{ "visible": "yes" }""", out Document _);
        Assert.False(field.Value);
    }

    [Fact]
    public void Value_MissingKey_ReadsOff()
    {
        BooleanFieldViewModel field = Field("""{ }""", out Document _);
        Assert.False(field.Value);
    }

    [Fact]
    public void Value_SetOnAMissingKey_AddsTheKey()
    {
        BooleanFieldViewModel field = Field("""{ }""", out Document document);
        field.Value = true;
        Assert.True(document.Root["visible"]?.GetValue<bool>());
    }

    [Fact]
    public void Value_AfterUndo_ReadsTheOldFlag()
    {
        BooleanFieldViewModel field = Field("""{ "visible": true }""", out Document document);
        field.Value = false;
        document.Undo();
        Assert.True(field.Value);
    }

    [Fact]
    public void RefreshValue_Always_RaisesValueChanged()
    {
        BooleanFieldViewModel field = Field("""{ "visible": true }""", out Document _);
        List<string?> names = [];
        field.PropertyChanged += (_, arguments) => names.Add(arguments.PropertyName);
        field.RefreshValue();
        Assert.Equal([nameof(BooleanFieldViewModel.Value)], names);
    }

    [Fact]
    public void RefreshError_TextInABooleanField_ReportsTheMessage()
    {
        BooleanFieldViewModel field = Field("""{ "visible": "yes" }""", out Document _);
        field.RefreshError();
        Assert.Equal("Must be on or off", field.Error);
    }

    [Fact]
    public void Label_FromSchema_UsesTheTitle()
    {
        BooleanFieldViewModel field = Field("""{ "visible": true }""", out Document _);
        Assert.Equal("Show in menu", field.Label);
    }
}
