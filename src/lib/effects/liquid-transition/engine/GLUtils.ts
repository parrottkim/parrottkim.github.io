import type { UniformValue, Uniforms, ShaderSource, PassConfig, UniformInfo } from './types.js';
// 着色器程序类
export class ShaderProgram {
    gl;
    program;
    uniforms = new Map<string, UniformInfo>();
    attributes = new Map<string, {location: number; size: number; type: number}>();
    constructor(gl: WebGL2RenderingContext, source: ShaderSource) {
        this.gl = gl;
        this.program = this.createProgram(source);
        this.detectAttributes();
        this.detectUniforms();
    }
    createShader(type: number, source: string) {
        const gl = this.gl;
        const shader = gl.createShader(type);
        if (!shader)
            throw new Error("Failed to create shader");
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
            const info = gl.getShaderInfoLog(shader);
            gl.deleteShader(shader);
            throw new Error(`Shader compile error: ${info}`);
        }
        return shader;
    }
    createProgram(source: ShaderSource) {
        const gl = this.gl;
        const program = gl.createProgram();
        if (!program)
            throw new Error("Failed to create program");
        const vertexShader = this.createShader(gl.VERTEX_SHADER, source.vertex);
        const fragmentShader = this.createShader(gl.FRAGMENT_SHADER, source.fragment);
        gl.attachShader(program, vertexShader);
        gl.attachShader(program, fragmentShader);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
            const info = gl.getProgramInfoLog(program);
            gl.deleteProgram(program);
            throw new Error(`Program link error: ${info}`);
        }
        gl.deleteShader(vertexShader);
        gl.deleteShader(fragmentShader);
        return program;
    }
    detectAttributes() {
        const gl = this.gl;
        const numAttributes = gl.getProgramParameter(this.program, gl.ACTIVE_ATTRIBUTES);
        for (let i = 0; i < numAttributes; i++) {
            const info = gl.getActiveAttrib(this.program, i);
            if (!info)
                continue;
            const location = gl.getAttribLocation(this.program, info.name);
            this.attributes.set(info.name, {
                location,
                size: info.size,
                type: info.type,
            });
        }
    }
    detectUniforms() {
        const gl = this.gl;
        const numUniforms = gl.getProgramParameter(this.program, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < numUniforms; i++) {
            const info = gl.getActiveUniform(this.program, i);
            if (!info)
                continue;
            const location = gl.getUniformLocation(this.program, info.name);
            if (!location)
                continue;
            const originalName = info.name;
            const arrayRegex = /\[\d+\]$/;
            if (arrayRegex.test(originalName)) {
                const baseName = originalName.replace(arrayRegex, '');
                this.uniforms.set(baseName, {
                    location,
                    type: info.type,
                    value: null,
                    isArray: {
                        size: info.size
                    }
                });
            }
            else {
                this.uniforms.set(info.name, {
                    location,
                    type: info.type,
                    value: null,
                    isArray: false
                });
            }
        }
    }
    use() {
        this.gl.useProgram(this.program);
    }
    setUniform(name: string, value: UniformValue) {
        const gl = this.gl;
        const uniformInfo = this.uniforms.get(name);
        if (!uniformInfo)
            return;
        const location = uniformInfo.location;
        const previous = uniformInfo.value;
        if (Array.isArray(value) ? Array.isArray(previous) && previous.length === value.length && value.every((v, i) => v === previous[i]) : previous === value)
            return;
        uniformInfo.value = Array.isArray(value) ? value.slice() : value;
        if (uniformInfo.isArray && Array.isArray(value)) {
            switch (uniformInfo.type) {
                case gl.FLOAT:
                    gl.uniform1fv(uniformInfo.location, value);
                    break;
                case gl.FLOAT_VEC2:
                    gl.uniform2fv(uniformInfo.location, value);
                    break;
                case gl.FLOAT_VEC3:
                    gl.uniform3fv(uniformInfo.location, value);
                    break;
                case gl.FLOAT_VEC4:
                    gl.uniform4fv(uniformInfo.location, value);
                    break;
                // 添加其他类型的处理...
            }
        }
        else {
            switch (uniformInfo.type) {
                case gl.FLOAT:
                    gl.uniform1f(location, value as number);
                    break;
                case gl.FLOAT_VEC2:
                    gl.uniform2fv(location, value as number[]);
                    break;
                case gl.FLOAT_VEC3:
                    gl.uniform3fv(location, value as number[]);
                    break;
                case gl.FLOAT_VEC4:
                    gl.uniform4fv(location, value as number[]);
                    break;
                case gl.INT:
                    gl.uniform1i(location, value as number);
                    break;
                case gl.SAMPLER_2D:
                    gl.uniform1i(location, value as number);
                    break;
                case gl.FLOAT_MAT3:
                    gl.uniformMatrix3fv(location, false, value as number[]);
                    break;
                case gl.FLOAT_MAT4:
                    gl.uniformMatrix4fv(location, false, value as number[]);
                    break;
                // case gl.ARRAY
            }
        }
    }
    getAttributeLocation(name: string) {
        const attribute = this.attributes.get(name);
        return attribute ? attribute.location : -1;
    }
    dispose() {
        const gl = this.gl;
        // 删除着色器程序
        if (this.program) {
            // 获取附加的着色器
            const shaders = gl.getAttachedShaders(this.program);
            // 删除每个着色器
            if (shaders) {
                shaders.forEach(shader => {
                    gl.deleteShader(shader);
                });
            }
            // 删除程序
            gl.deleteProgram(this.program);
        }
        // 清理映射
        this.uniforms.clear();
        this.attributes.clear();
    }
}
// 帧缓冲区类
export class FrameBuffer {
    gl;
    fbo;
    texture;
    depthTexture;
    width;
    height;
    constructor(gl: WebGL2RenderingContext, width: number, height: number) {
        this.gl = gl;
        this.width = width;
        this.height = height;
        // 创建FBO和附件
        const { fbo, texture, depthTexture } = this.createFramebuffer();
        this.fbo = fbo;
        this.texture = texture;
        this.depthTexture = depthTexture;
    }
    createFramebuffer() {
        const gl = this.gl;
        // 创建并绑定FBO
        const fbo = gl.createFramebuffer();
        if (!fbo)
            throw new Error("Failed to create framebuffer");
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        // 创建颜色附件
        const texture = gl.createTexture();
        if (!texture)
            throw new Error("Failed to create texture");
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, this.width, this.height, 0, gl.RGBA, gl.FLOAT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        // 创建深度附件
        const depthTexture = gl.createTexture();
        if (!depthTexture)
            throw new Error("Failed to create depth texture");
        gl.bindTexture(gl.TEXTURE_2D, depthTexture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, this.width, this.height, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depthTexture, 0);
        // 检查FBO状态
        const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
        if (status !== gl.FRAMEBUFFER_COMPLETE) {
            throw new Error(`Framebuffer is incomplete: ${status}`);
        }
        // 解绑
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);
        return { fbo, texture, depthTexture };
    }
    bind() {
        this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, this.fbo);
    }
    unbind() {
        this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null);
    }
    getTexture() {
        return this.texture;
    }
    getDepthTexture() {
        return this.depthTexture;
    }
    resize(width: number, height: number) {
        this.width = width;
        this.height = height;
        // 重新创建纹理附件
        this.gl.bindTexture(this.gl.TEXTURE_2D, this.texture);
        this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA16F, width, height, 0, this.gl.RGBA, this.gl.FLOAT, null);
        this.gl.bindTexture(this.gl.TEXTURE_2D, this.depthTexture);
        this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.DEPTH_COMPONENT24, width, height, 0, this.gl.DEPTH_COMPONENT, this.gl.UNSIGNED_INT, null);
        this.gl.bindTexture(this.gl.TEXTURE_2D, null);
    }
    dispose() {
        const gl = this.gl;
        gl.deleteFramebuffer(this.fbo);
        gl.deleteTexture(this.texture);
        gl.deleteTexture(this.depthTexture);
    }
}
// 渲染通道类
export class RenderPass {
    gl;
    program;
    frameBuffer;
    vao;
    config: PassConfig;
    constructor(gl: WebGL2RenderingContext, shaderSource: ShaderSource, outputToScreen = false) {
        this.gl = gl;
        this.config = { name: "", shader: shaderSource };
        this.program = new ShaderProgram(gl, shaderSource);
        this.frameBuffer = !outputToScreen
            ? new FrameBuffer(gl, gl.canvas.width, gl.canvas.height)
            : null;
        this.vao = this.createVAO();
    }
    createVAO() {
        const gl = this.gl;
        // 创建并绑定VAO
        const vao = gl.createVertexArray();
        if (!vao)
            throw new Error("Failed to create VAO");
        gl.bindVertexArray(vao);
        // 创建并设置顶点缓冲区
        const buffer = gl.createBuffer();
        if (!buffer)
            throw new Error("Failed to create buffer");
        const vertices = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
        // 设置顶点属性
        const positionLoc = this.program.getAttributeLocation("a_position");
        gl.enableVertexAttribArray(positionLoc);
        gl.vertexAttribPointer(positionLoc, 2, gl.FLOAT, false, 0, 0);
        // 解绑
        gl.bindVertexArray(null);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        return vao;
    }
    setConfig(config: PassConfig) {
        this.config = config;
    }
    render(uniforms: Uniforms) {
        const gl = this.gl;
        // 绑定FBO
        if (this.frameBuffer) {
            this.frameBuffer.bind();
        }
        else {
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }
        // 使用着色器程序
        this.program.use();
        // 设置uniforms
        if (uniforms) {
            let textureCount = 0;
            Object.entries(uniforms).forEach(([name, value]) => {
                if (value instanceof WebGLTexture) {
                    gl.activeTexture(gl.TEXTURE0 + textureCount);
                    gl.bindTexture(gl.TEXTURE_2D, value);
                    this.program.setUniform(name, textureCount); // 绑定为纹理单元编号
                    textureCount += 1;
                }
                else {
                    this.program.setUniform(name, value);
                }
            });
        }
        // 绑定VAO并绘制
        gl.bindVertexArray(this.vao);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        gl.bindVertexArray(null);
        // 解绑FBO
        if (this.frameBuffer) {
            this.frameBuffer.unbind();
        }
    }
    getOutputTexture() {
        return this.frameBuffer ? this.frameBuffer.getTexture() : null;
    }
    resize(width: number, height: number) {
        if (this.frameBuffer) {
            this.frameBuffer.resize(width, height);
        }
    }
    dispose() {
        if (this.frameBuffer) {
            this.frameBuffer.dispose();
        }
        this.program.dispose();
        // 获取并删除顶点缓冲区
        const gl = this.gl;
        gl.bindVertexArray(this.vao);
        const buffer = gl.getVertexAttrib(0, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING);
        gl.bindBuffer(gl.ARRAY_BUFFER, null);
        gl.deleteBuffer(buffer);
        gl.deleteVertexArray(this.vao);
    }
}
// 多通道渲染器类
export class MultiPassRenderer {
    gl;
    passes = new Map<string, RenderPass>();
    passesArray: RenderPass[] = [];
    globalUniforms: Uniforms = {};
    constructor(canvas: HTMLCanvasElement, configs: PassConfig[]) {
        const gl = canvas.getContext("webgl2");
        if (!gl)
            throw new Error("WebGL 2 not supported");
        // 检查浮点纹理扩展
        const ext = gl.getExtension("EXT_color_buffer_float");
        if (!ext)
            throw new Error("EXT_color_buffer_float not supported");
        this.gl = gl;
        const passesArray: RenderPass[] = [];
        for (const [index, cfg] of configs.entries()) {
            const pass = new RenderPass(gl, cfg.shader, cfg.outputToScreen);
            pass.setConfig(cfg);
            this.passes.set(cfg.name, pass);
            passesArray[index] = pass;
        }
        this.passesArray = passesArray;
    }
    resize(width: number, height: number) {
        this.passesArray.forEach((pass) => {
            pass.resize(width, height);
        });
    }
    /**
     * 设置全局uniform，将应用于所有渲染通道
     * @param name uniform名称
     * @param value uniform值
     */
    setUniform(name: string, value: UniformValue) {
        this.globalUniforms[name] = value;
    }
    /**
     * 批量设置全局uniforms
     * @param uniforms uniform对象
     */
    setUniforms(uniforms: Uniforms) {
        Object.assign(this.globalUniforms, uniforms);
    }
    /**
     * 清除特定的全局uniform
     * @param name uniform名称
     */
    clearUniform(name: string) {
        delete this.globalUniforms[name];
    }
    /**
     * 清除所有全局uniforms
     */
    clearAllUniforms() {
        this.globalUniforms = {};
    }
    render(passUniforms: Record<string, Uniforms> | Uniforms[], skipBlur = false) {
        // const gl = this.gl;
        this.passesArray.forEach((pass, index) => {
            if (skipBlur && ["vBlurPass", "hBlurPass"].includes(pass.config.name))
                return;
            // 合并全局uniforms和通道特定uniforms
            const uniforms = { ...this.globalUniforms };
            // 添加通道特定的uniforms（如果有）
            if (passUniforms) {
                if (Array.isArray(passUniforms)) {
                    Object.assign(uniforms, passUniforms[index]);
                }
                else {
                    Object.assign(uniforms, passUniforms[pass.config.name] ?? null);
                }
            }
            // 添加输入纹理
            if (pass.config.inputs) {
                Object.entries(pass.config.inputs).forEach(([uniformName, fromPassName]) => {
                    const fromPass = this.passes.get(skipBlur && fromPassName === "hBlurPass" ? "bgPass" : fromPassName);
                    uniforms[uniformName] = fromPass?.getOutputTexture();
                });
            }
            pass.render(uniforms);
            // 渲染后解绑纹理
            // if (index > 0) {
            //   gl.bindTexture(gl.TEXTURE_2D, null);
            // }
        });
    }
    /**
       * 清理所有渲染资源
       */
    dispose() {
        const gl = this.gl;
        // 清理所有渲染通道
        this.passes.forEach(pass => {
            pass.dispose();
        });
        this.passes.clear();
        this.clearAllUniforms();
        // 解绑当前绑定的任何缓冲区
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.bindTexture(gl.TEXTURE_2D, null);
    }
}
